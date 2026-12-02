import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

// Bundle worker locally via Vite so multi-page PDF scanning works 100% offline in GitHub Pages PWA
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface RenderedPdfPage {
  pageNumber: number;
  totalPages: number;
  imageData: ImageData;
  width: number;
  height: number;
}

/**
 * Render every page of a multi-page ADF scanner PDF into crisp ImageData frames
 * ready for 4-corner fiducial detection, homography unwarping, QR auto-pairing, and OMR grading.
 */
export async function* iterPdfPagesAsImageData(
  file: File,
  targetLongSide = 1650
): AsyncGenerator<RenderedPdfPage> {
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuffer) });
  const pdf = await loadingTask.promise;
  const totalPages = pdf.numPages;

  try {
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      const baseViewport = page.getViewport({ scale: 1 });
      const longest = Math.max(baseViewport.width, baseViewport.height);
      const scale = Math.max(1.2, Math.min(3.0, targetLongSide / Math.max(1, longest)));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      // Ensure crisp white paper background before rendering PDF page
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport,
        canvas,
      }).promise;

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      page.cleanup();

      yield {
        pageNumber,
        totalPages,
        imageData,
        width: canvas.width,
        height: canvas.height,
      };
    }
  } finally {
    await pdf.cleanup();
    await loadingTask.destroy();
  }
}
