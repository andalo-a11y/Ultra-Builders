// The file types anyone may attach on the site (owner decision 2026-12-07, plan docs/adr/plan-photos-copy.md):
// photos/screenshots, PDFs, videos, Office files, CSV/text and CAD drawings, up to 500 MB. The database
// (private.hub_type_ok, 0020) and the storage bucket enforce the same list; this copy only gives a friendly message
// first and names the type from the file extension when the browser doesn't know it (DWG, DXF, some Office files).
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

export const EXT_TYPES: Record<string, string> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif",
  pdf: "application/pdf",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime",
  doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv", txt: "text/plain",
  dwg: "image/vnd.dwg", dxf: "image/vnd.dxf",
};

// For <input type=file accept=…>: extensions plus the families phones understand (camera, library).
export const ACCEPT_ALL = "image/*,video/mp4,video/quicktime," + Object.keys(EXT_TYPES).map((e) => "." + e).join(",");

// Types a browser may show inside our site; everything else is always downloaded.
export const INLINE_TYPE = /^(image\/(jpeg|png|webp|gif)|application\/pdf|video\/(mp4|quicktime))$/;

// The same rules as a plain-JavaScript function for the Hub page (src/hub/shim.ts), which has no build step.
// ubPrep(file) → Promise<{blob, name, type}>; photos are redrawn on a canvas (drops GPS, camera and time data).
export const PREP_JS = `
  var UB_TYPES = ${JSON.stringify(EXT_TYPES)}, UB_MAX = ${MAX_UPLOAD_BYTES}, UB_SIDE = 4000;
  function ubType(file){
    var ext = (/\\.([a-z0-9]+)$/i.exec(file.name || '') || [])[1];
    ext = ext ? ext.toLowerCase() : '';
    var t = UB_TYPES[ext];
    if (t) return t;
    for (var k in UB_TYPES) if (UB_TYPES[k] === file.type) return file.type;
    return null;
  }
  function ubPrep(file){
    var name = file.name || 'file', type = ubType(file);
    if (file.size > UB_MAX) return Promise.reject(new Error(name + ' is larger than 500 MB.'));
    if (!type) return Promise.reject(new Error(name + ': this kind of file can’t be uploaded. Photos, PDFs, videos, Office, CSV and CAD files are fine.'));
    if (type === 'application/pdf') return file.slice(0, 5).text().then(function(h){
      if (h !== '%PDF-') throw new Error(name + ' isn’t a real PDF.');
      return {blob: file, name: name, type: type};
    });
    if (!/^image\\/(jpeg|png|webp|gif|heic|heif)$/.test(type)) return Promise.resolve({blob: file, name: name, type: type});
    return createImageBitmap(file, {imageOrientation: 'from-image'}).catch(function(){
      throw new Error(name + ' couldn’t be opened as a photo. Try a JPEG or PNG.');
    }).then(function(bmp){
      var s = Math.min(1, UB_SIDE / Math.max(bmp.width, bmp.height));
      var c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(bmp.width * s)); c.height = Math.max(1, Math.round(bmp.height * s));
      var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close && bmp.close();
      return new Promise(function(res){ c.toBlob(res, 'image/jpeg', 0.85); });
    }).then(function(b){
      if (!b) throw new Error(name + ' couldn’t be converted.');
      return {blob: b, name: name.replace(/\\.[^.]+$/, '') + '.jpg', type: 'image/jpeg'};
    });
  }
`;
