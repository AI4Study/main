const {execFileSync}=require('node:child_process');
const path=require('node:path');

module.exports=async function(context){
  if(context.electronPlatformName!=='darwin')return;
  const app=path.join(context.appOutDir,context.packager.appInfo.productFilename+'.app');
  // Finder metadata inherited from local build inputs invalidates codesign.
  // Only remove these two signing-incompatible attributes from the new bundle.
  for(const attribute of ['com.apple.FinderInfo','com.apple.ResourceFork'])
    execFileSync('/usr/bin/xattr',['-dr',attribute,app],{stdio:'inherit'});
};
