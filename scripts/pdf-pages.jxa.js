ObjC.import('PDFKit');
// osascript calls run() as the entry point.
// oxlint-disable-next-line no-unused-vars
function run(argv){const d=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));const n=d.pageCount;const out={};for(let i=0;i<n;i++){out[i+1]=ObjC.unwrap(d.pageAtIndex(i).string)||""}return JSON.stringify(out)}
