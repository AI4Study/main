import {parentPort,workerData} from 'node:worker_threads';
import {parseFile} from './file-parser.mjs';
import {renderPdfPages,renderPdfRegion} from './pdf-document.mjs';

try{
  const {file,name,out,options,pages,region}=workerData;
  const result=region ? await renderPdfRegion(file,out,region) : pages ? await renderPdfPages(file,out,pages) : await parseFile(file,name,out,options);
  parentPort.postMessage({ok:true,result});
}catch(error){parentPort.postMessage({ok:false,message:error.message});}
