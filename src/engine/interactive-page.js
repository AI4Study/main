(() => {
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const policy="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
 function documentHTML(source) {
  // Put the enforced policy before model markup; omit navigation metadata.
  const body=String(source).replace(/<meta\b[^>]*>/gi,'').replace(/<base\b[^>]*>/gi,'');
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="'+esc(policy)+'"><style>html{color-scheme:light}body{font:16px/1.6 system-ui;margin:16px;overflow-wrap:anywhere}*{box-sizing:border-box}img,svg,canvas{max-width:100%}</style></head><body>'+body+'</body></html>';
 }
 function render(block) {
  if(typeof block?.html!=='string'||!block.html.trim()||block.html.length>120000)return '<p role="status">互动网页未能显示：内容缺失或过长。</p>';
  const aspect=Number.isFinite(block.aspect)?Math.min(1200,Math.max(260,block.aspect)):400;
  const size=block.paired?'height:calc(min(48cqi, 365px) + 212px);min-height:355px;':block.compact?'height:auto;aspect-ratio:640 / '+aspect+';min-height:300px;':'height:520px;';
  return '<iframe class="interactive-page" sandbox="allow-scripts" referrerpolicy="no-referrer" allow="camera \'none\'; microphone \'none\'; geolocation \'none\'; clipboard-read \'none\'; clipboard-write \'none\'" title="'+esc(block.title||'互动演示')+'" srcdoc="'+esc(documentHTML(block.html))+'" style="display:block;width:100%;'+size+'max-width:100%;border:1px solid #e3e9f0;border-radius:12px;background:white;resize:vertical"></iframe>';
 }
 window.InteractivePage={render,documentHTML};
})();
