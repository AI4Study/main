function guardSubframeNavigation(event){
 if(event.isMainFrame)return;
 if(event.url!=='about:blank'&&event.url!=='about:srcdoc')event.preventDefault();
}
module.exports={guardSubframeNavigation};
