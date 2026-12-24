// Stub module used to exclude unused optional dependencies of jsPDF
// (html2canvas, canvg, dompurify) from the production bundle.
// jsPDF only needs these for its .html() and .svg() methods which
// this extension does not use.
export default undefined;
