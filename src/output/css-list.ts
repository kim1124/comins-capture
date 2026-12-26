/** Splits a serialized CSS value outside parentheses, without empty parts. */
export function splitTopLevel(value:string,separator:','|' '):string[] {
 const parts:string[]=[];let depth=0,part='';
 for(const char of value){
  if(char==='(')depth++;else if(char===')')depth--;
  if(char===separator&&depth===0){if(part.trim())parts.push(part);part='';}else part+=char;
 }
 if(part.trim())parts.push(part);
 return parts;
}
