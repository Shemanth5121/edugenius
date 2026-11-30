import JSZip from 'jszip';
import mammoth from 'mammoth';
import { ocrPdfWithGemini, ocrSlideImagesWithGemini } from './gemini.ts';

export interface ExtractionResult {
  text: string;
  pageCount: number;
  wordCount: number;
  extractionMethod: 'text' | 'ocr_gemini';
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function extractXmlSlideParagraphs(xml: string): string {
  // Split by paragraphs <a:p> so slide bullets and headings keep natural line breaks
  const paragraphs = xml.split(/<\/a:p>/i);
  const lines: string[] = [];
  for (const p of paragraphs) {
    const matches = p.match(/<a:t[^>]*>([\s\S]*?)<\/a:t>/gi);
    if (!matches) continue;
    const textRun = matches
      .map((tag) => decodeXmlEntities(tag.replace(/<\/?a:t[^>]*>/gi, '')))
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (textRun) {
      lines.push(textRun);
    }
  }
  return lines.join('\n').trim();
}

function extractBinaryPptText(buffer: Buffer): string {
  // Legacy binary .ppt (OLE2) stores slide text predominantly in UTF-16LE and ASCII runs
  const chunks: string[] = [];
  // Scan ASCII printable runs >= 12 chars
  const asciiMatches = buffer.toString('latin1').match(/[A-Za-z0-9 ,.;:!?'"()\-/%]{16,}/g) || [];
  const noiseRegex =
    /(Microsoft|PowerPoint|Arial|Calibri|Times New Roman|Tahoma|Verdana|Root Entry|Current User|Pictures|SummaryInformation|DocumentSummaryInformation|Click to add)/i;

  for (const m of asciiMatches) {
    const clean = m.replace(/\s+/g, ' ').trim();
    if (clean.length >= 16 && !noiseRegex.test(clean) && /[a-z]{3,}/.test(clean)) {
      chunks.push(clean);
    }
  }

  // Scan UTF-16LE runs (common in PPT TextCharsAtom)
  const utf16Text = buffer.toString('utf16le');
  const utf16Matches = utf16Text.match(/[A-Za-z0-9 ,.;:!?'"()\-/%]{16,}/g) || [];
  for (const m of utf16Matches) {
    const clean = m.replace(/\s+/g, ' ').trim();
    if (clean.length >= 16 && !noiseRegex.test(clean) && /[a-z]{3,}/.test(clean)) {
      chunks.push(clean);
    }
  }

  // Deduplicate adjacent identical runs
  const unique = Array.from(new Set(chunks));
  return unique.join('\n').trim();
}

export async function extractTextFromBuffer(
  buffer: Buffer,
  fileType: 'pdf' | 'docx' | 'pptx' | 'ppt' | 'txt',
  filename: string
): Promise<ExtractionResult> {
  if (fileType === 'txt') {
    const text = buffer.toString('utf-8').replace(/\r\n/g, '\n').trim();
    if (!text) {
      throw new Error('The uploaded TXT file is empty.');
    }
    return {
      text,
      pageCount: Math.max(1, Math.ceil(text.length / 3000)),
      wordCount: countWords(text),
      extractionMethod: 'text',
    };
  }

  if (fileType === 'docx') {
    const result = await mammoth.extractRawText({ buffer });
    const text = (result.value || '').trim();
    if (!text) {
      throw new Error('Could not extract readable text from this DOCX file.');
    }
    return {
      text,
      pageCount: Math.max(1, Math.ceil(text.length / 3000)),
      wordCount: countWords(text),
      extractionMethod: 'text',
    };
  }

  if (fileType === 'pptx') {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(buffer);
    } catch {
      throw new Error(
        'This file does not appear to be a valid .pptx archive. If it is an older .ppt file, ensure it has a .ppt extension or export as .pptx / .pdf.'
      );
    }

    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
        return na - nb;
      });

    if (slideFiles.length === 0) {
      throw new Error('No slides were found inside this PowerPoint (.pptx) presentation.');
    }

    const slideTexts: string[] = [];
    for (const slidePath of slideFiles) {
      const slideNum = slidePath.match(/slide(\d+)\.xml/i)?.[1] || '?';
      const xml = await zip.files[slidePath].async('string');
      const bodyText = extractXmlSlideParagraphs(xml);

      // Include speaker notes if available
      const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
      let notesText = '';
      if (zip.files[notesPath]) {
        const notesXml = await zip.files[notesPath].async('string');
        notesText = extractXmlSlideParagraphs(notesXml);
      }

      if (bodyText || notesText) {
        let combined = `--- Slide ${slideNum} ---\n${bodyText}`;
        if (notesText) {
          combined += `\n[Speaker Notes]: ${notesText}`;
        }
        slideTexts.push(combined.trim());
      }
    }

    const fullSlideText = slideTexts.join('\n\n').trim();
    if (fullSlideText.length >= 80) {
      return {
        text: fullSlideText,
        pageCount: slideFiles.length,
        wordCount: countWords(fullSlideText),
        extractionMethod: 'text',
      };
    }

    // Fallback: If slides are image-only, extract embedded slide images for Gemini OCR
    const mediaImages: { mimeType: string; data: string }[] = [];
    const mediaKeys = Object.keys(zip.files)
      .filter((name) => /^ppt\/media\/.*\.(png|jpg|jpeg|webp)$/i.test(name))
      .slice(0, 8);

    for (const key of mediaKeys) {
      const ext = key.split('.').pop()?.toLowerCase() || 'png';
      const mimeType =
        ext === 'jpg' || ext === 'jpeg'
          ? 'image/jpeg'
          : ext === 'webp'
            ? 'image/webp'
            : 'image/png';
      const b64 = await zip.files[key].async('base64');
      mediaImages.push({ mimeType, data: b64 });
    }

    if (mediaImages.length > 0) {
      const ocrText = await ocrSlideImagesWithGemini(mediaImages, filename);
      const merged = fullSlideText ? `${fullSlideText}\n\n${ocrText}` : ocrText;
      return {
        text: merged,
        pageCount: slideFiles.length,
        wordCount: countWords(merged),
        extractionMethod: 'ocr_gemini',
      };
    }

    throw new Error('Could not find readable text or slide images inside this .pptx presentation.');
  }

  if (fileType === 'ppt') {
    const text = extractBinaryPptText(buffer);
    if (text.length < 80) {
      throw new Error(
        'Legacy binary .ppt file contains minimal extractable text (it may be encrypted or image-only). Please save it as .pptx or .pdf and re-upload.'
      );
    }
    return {
      text,
      pageCount: Math.max(1, Math.ceil(text.length / 1200)),
      wordCount: countWords(text),
      extractionMethod: 'text',
    };
  }

  // PDF extraction using pdfjs-dist pure JS build
  let pageCount = 1;
  let pdfText = '';
  try {
    const pdfjsLib = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
    });
    const pdfDoc = await loadingTask.promise;
    pageCount = pdfDoc.numPages || 1;
    const pages: string[] = [];
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const content = await page.getTextContent();
      const strings = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean);
      const pageStr = strings.join(' ').replace(/\s+/g, ' ').trim();
      if (pageStr) {
        pages.push(`--- Page ${i} ---\n${pageStr}`);
      }
    }
    pdfText = pages.join('\n\n').trim();
  } catch (err) {
    console.warn('pdfjs-dist extraction warning, falling back to Gemini OCR if needed:', err);
  }

  if (pdfText.length < 80) {
    const base64 = buffer.toString('base64');
    const ocrText = await ocrPdfWithGemini(base64, filename);
    return {
      text: ocrText,
      pageCount,
      wordCount: countWords(ocrText),
      extractionMethod: 'ocr_gemini',
    };
  }

  return {
    text: pdfText,
    pageCount,
    wordCount: countWords(pdfText),
    extractionMethod: 'text',
  };
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}
