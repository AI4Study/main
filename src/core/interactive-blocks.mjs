// Interactive documents are data. Only the sandboxed preview may execute them.
export function interactiveBlock(value) {
 const html=typeof value?.html==='string'?value.html.trim():'';
 if(!html||html.length>120000||!/<(?:html|body|button|input|canvas|svg|select)\b/i.test(html))return null;
 return {t:'view',kind:'html',title:String(value.title||'互动演示').slice(0,120),
  alt:String(value.alt||'操作页面中的控件，观察变化。').slice(0,400),html};
}
export function wantsInteractive(question='') {
 return /互动|交互|可(?:以)?点击|滑块|拖动|动画|仿真|模拟器/.test(question)
  &&!/(?:只看|只要|只输出|只展示).{0,12}(?:源码|代码)|(?:不要|无需)运行/.test(question);
}
export function recoverInteractiveBlocks(blocks,question) {
 if(!Array.isArray(blocks)||!wantsInteractive(question)||blocks.some(b=>b?.kind==='html'))return blocks;
 let found=false;
 return blocks.flatMap(block=>{
  if(found||block?.t!=='text'||typeof block.md!=='string')return [block];
  const match=/```html[^\n]*\n([\s\S]*?)```/i.exec(block.md);
  const page=match&&interactiveBlock({html:match[1]});
  if(!page||!/<(?:!doctype\s+html|html)\b/i.test(page.html))return [block];
  found=true;const before=block.md.slice(0,match.index).trim(),after=block.md.slice(match.index+match[0].length).trim();
  return [...(before?[{...block,md:before}]:[]),page,...(after?[{...block,md:after}]:[])];
 });
}
