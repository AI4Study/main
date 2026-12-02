import {parentPort,workerData} from 'node:worker_threads';
import {parseFile} from './file-parser.mjs';
try{parentPort.postMessage({ok:true,result:await parseFile(workerData.file,workerData.name,workerData.out,workerData.options)});}catch(e){parentPort.postMessage({ok:false,message:e.message});}
