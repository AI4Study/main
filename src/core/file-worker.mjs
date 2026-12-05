import {parentPort,workerData} from 'node:worker_threads';
import {parseFile} from './file-parser.mjs';
import {renderPdfPages} from './pdf-document.mjs';

try{
  const {file,name,out,options,pages}=workerData;
  const result=pages ? await renderPdfPages(file,out,pages) : await parseFile(file,name,out,options);
  parentPort.postMessage({ok:true,result});
}catch(error){parentPort.postMessage({ok:false,message:error.message});}
