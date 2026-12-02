import { jsPDF } from 'jspdf';
import { GradedPaper, InstructorProfile, Quiz, Student } from '../types';
import { getPaperMedia } from './imageStore';

export interface AnnotatedPdfEntry {
  paper: GradedPaper;
  student?: Student;
  quiz?: Quiz;
}

/**
 * Render an updated copy of the paper's annotated sheet image if needed,
 * ensuring the latest score, correct count, and instructor name/signature are crisp.
 */
async function resolvePaperImageDataUrl(paper: GradedPaper): Promise<string> {
  if (paper.annotatedImageDataUrl) return paper.annotatedImageDataUrl;
  const cached = await getPaperMedia(paper.id);
  return cached?.annotatedImageDataUrl ?? '';
}

/**
 * Generate and download a multi-page A4 PDF containing every filtered student's
 * visual graded OMR sheet (green correct circles, red wrong circles, amber expected rings,
 * NDP/Kursus/Semester highlights, bottom-left Disemak oleh, and bottom-right KEPUTUSAN MARKAH).
 */
export async function downloadGradedSheetsPdf(params: {
  entries: AnnotatedPdfEntry[];
  filterCourse: string;
  filterSemester: string;
  filterQuizName?: string;
  instructor: InstructorProfile;
}): Promise<{ exportedPages: number; skippedWithoutImage: number }> {
  const { entries, filterCourse, filterSemester, filterQuizName, instructor } = params;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const marginX = 8;
  const headerH = 16;
  const footerH = 8;

  // Sheet aspect ratio is 900x1200 (3:4)
  const availW = pageW - marginX * 2; // 194mm
  const availH = pageH - headerH - footerH - 4; // 269mm
  const targetRatio = 900 / 1200; // 0.75
  let imgW = availW;
  let imgH = imgW / targetRatio;
  if (imgH > availH) {
    imgH = availH;
    imgW = imgH * targetRatio;
  }
  const imgX = (pageW - imgW) / 2;
  const imgY = headerH + 2;

  let skippedWithoutImage = 0;
  const resolvedEntries: Array<{ entry: AnnotatedPdfEntry; imgUrl: string }> = [];

  for (const entry of entries) {
    const imgUrl = await resolvePaperImageDataUrl(entry.paper);
    if (!imgUrl) {
      skippedWithoutImage++;
    } else {
      resolvedEntries.push({ entry, imgUrl });
    }
  }

  if (resolvedEntries.length === 0) {
    return { exportedPages: 0, skippedWithoutImage };
  }

  const totalTarget = resolvedEntries.length;
  const todayStr = new Date().toLocaleDateString('ms-MY');
  let exportedPages = 0;

  for (let i = 0; i < resolvedEntries.length; i++) {
    const {
      entry: { paper, student, quiz },
      imgUrl,
    } = resolvedEntries[i];

    if (exportedPages > 0) {
      doc.addPage('a4', 'portrait');
    }
    exportedPages++;

    const displayName =
      paper.studentNameOverride || student?.name || paper.ocrName || 'Pelajar Belum Ditetapkan';
    const ndp = paper.studentCode || student?.studentCode || '—';
    const course = paper.detectedCourse || student?.course || '—';
    const sem = paper.detectedSemester || student?.semester || '—';
    const quizTitle = quiz?.name || paper.qrMatchedQuizName || 'Penilaian OMR';
    const totalQ = paper.questions.length || quiz?.questionCount || 0;
    const pctRounded = Math.round(paper.percentage);

    // Compact navy top info bar on each A4 page
    doc.setFillColor(30, 58, 138); // #1e3a8a
    doc.rect(marginX, 5, availW, 11, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(
      `${displayName.toUpperCase()}  |  NDP: ${ndp}  |  ${course} (Sem ${sem})`,
      marginX + 3,
      9.6,
      { maxWidth: availW - 46 }
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.8);
    doc.setTextColor(219, 234, 254);
    doc.text(quizTitle, marginX + 3, 14.1, { maxWidth: availW - 46 });

    // Right score pill on header bar
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    if (pctRounded >= 70) doc.setTextColor(74, 222, 128);
    else if (pctRounded >= 50) doc.setTextColor(251, 191, 36);
    else doc.setTextColor(248, 113, 113);
    doc.text(
      `${paper.correctCount}/${totalQ} (${pctRounded}%)`,
      pageW - marginX - 3,
      11.6,
      { align: 'right' }
    );

    // Full annotated OMR sheet image (identical to Simulation output!)
    const fmt = imgUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
    doc.addImage(imgUrl, fmt, imgX, imgY, imgW, imgH, undefined, 'FAST');

    // Subtle border around sheet image
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.rect(imgX, imgY, imgW, imgH);

    // Clean footer bar
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const reviewer = instructor.name?.trim() ? `Disemak oleh: ${instructor.name.trim()}` : 'Sistem Semakan OMR ADTEC JTM Kuantan';
    doc.text(`${reviewer}  •  Tarikh: ${todayStr}`, marginX, pageH - 4);
    doc.text(
      `Halaman ${exportedPages} / ${totalTarget}`,
      pageW - marginX,
      pageH - 4,
      { align: 'right' }
    );
  }

  if (exportedPages === 0) {
    return { exportedPages: 0, skippedWithoutImage };
  }

  const safeCourse = filterCourse === 'ALL' ? 'SemuaKursus' : filterCourse;
  const safeSem = filterSemester === 'ALL' ? 'SemuaSem' : `Sem${filterSemester}`;
  const safeQuiz = filterQuizName
    ? `-${filterQuizName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 22)}`
    : '';
  const dateSlug = new Date().toISOString().slice(0, 10);
  doc.save(`Kertas-Semakan-${safeCourse}-${safeSem}${safeQuiz}-${dateSlug}.pdf`);

  return { exportedPages, skippedWithoutImage };
}
