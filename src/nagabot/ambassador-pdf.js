import {parentPort,workerData} from 'node:worker_threads';
import {getDocumentProxy} from 'unpdf';

// Only the text layer is needed. Never follow document links or run forms.
async function extract(){
  const pdf=await getDocumentProxy(workerData,{isEvalSupported:false,useSystemFonts:false,
    disableFontFace:true,useWasm:false,isOffscreenCanvasSupported:false,verbosity:0});
  try{
    if(pdf.numPages>30)return {error:'pages'};
    let text='';
    for(let i=1;i<=pdf.numPages;i++){
      const page=await pdf.getPage(i);
      const {items}=await page.getTextContent();
      for(const item of items){
        if(item.str)text+=item.str+(item.hasEOL?'\n':' ');
        if(text.length>160000)return {error:'length'};
      }
      text+='\n';
      page.cleanup();
    }
    return {text};
  }finally{await pdf.loadingTask.destroy();}
}

extract().then(result=>parentPort.postMessage(result)).catch(()=>parentPort.postMessage({error:'pdf'}));
