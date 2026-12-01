// Windows display scaling can leave less logical space than the panel resolution.
function windowBounds(kind,workArea){
  const small=kind==='quick';
  const width=Math.min(small?560:1380,Math.max(1,workArea.width-24));
  const height=Math.min(small?740:920,Math.max(1,workArea.height-24));
  return {width,height,minWidth:Math.min(small?430:800,width),minHeight:Math.min(small?500:560,height)};
}
module.exports={windowBounds};
