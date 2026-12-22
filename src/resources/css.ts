import {CaptureError} from '../errors.js';
/** Conservative CSS token walk. Unsupported escape/indirection syntax fails closed. */
export function mapCssUrls(css:string,resolve:(url:string)=>string):string {
  const fail=():never=>{throw new CaptureError('UNSUPPORTED_CONTENT','prepare');};
  if(/[\x00-\x08\x0b\x0e-\x1f]/.test(css))fail();
  // `before` is the last significant character outside strings, so declaration
  // names are recognized without reading string contents as syntax.
  let out='',i=0,before='';
  while(i<css.length) {
    const c=css[i]!;
    if(c==='@'||c==='\\'||(c==='/'&&css[i+1]==='*'))fail();
    if(c==='"'||c==="'") {
      // Escapes are inert inside a closed string; raw newlines would end it early.
      let end=i+1;
      while(end<css.length&&css[end]!==c){
        if(css[end]==='\\')end++;
        if(end>=css.length||/[\n\r\f]/.test(css[end]!))fail();
        end++;
      }
      if(end>=css.length)fail();out+=css.slice(i,end+1);i=end+1;before=c;continue;
    }
    if(/[a-z_-]/i.test(c)) {
      const start=i++;while(i<css.length&&/[\w-]/.test(css[i]!))i++;
      const word=css.slice(start,i),lower=word.toLowerCase();
      if(['',';','{','}'].includes(before)&&(word.startsWith('--')||['behavior','-moz-binding'].includes(lower)&&/^\s*:/.test(css.slice(i))))fail();
      before='a';
      if(css[i]==='('&&['var','image','image-set','-webkit-image-set','paint','expression','src'].includes(lower))fail();
      if(lower==='url'&&css[i]==='(') {
        i++;while(/\s/.test(css[i]??'')&&i<css.length)i++;
        let value:string;
        if(css[i]==='"'||css[i]==="'") {
          const quote=css[i++]!,end=css.indexOf(quote,i);if(end<0)fail();value=css.slice(i,end);i=end+1;
          while(i<css.length&&/\s/.test(css[i]!))i++;
        }else {const start=i;while(i<css.length&&css[i]!==')')i++;value=css.slice(start,i).trim();if(/[\s('"<>\\]/.test(value))fail();}
        if(css[i]!==')'||!value!||/[\\\r\n\f]/.test(value!)||value!.includes('/*'))fail();i++;
        const resolved=resolve(value!);if(/["\\\r\n\f]/.test(resolved))fail();
        out+=`url("${resolved}")`;continue;
      }
      out+=word;continue;
    }
    if(!/\s/.test(c))before=c;
    out+=c;i++;
  }
  return out;
}
