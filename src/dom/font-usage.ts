// Keep unknown text and invalid descriptors. Only exclude a face when all
// of its ranges are provably disjoint from the captured text.
export function fontRangeMatcher(text:string):(range:string)=>boolean {
  // Combining marks and Jamo may compose differently across inline and
  // block boundaries. A single normalized string cannot prove exclusion.
  if(text.length>1_000_000||/[\p{Mark}\u00ad\u0590-\u08ff\u1100-\u11ff]/u.test(text))return ()=>true;
  // The face covering U+0020 supplies the line box metrics even when the text
  // has no space, so dropping it would move the baseline.
  const points=new Set<number>([32]);
  for(const form of [text,text.normalize('NFC'),text.normalize('NFD')]){
    for(const char of form)points.add(char.codePointAt(0)!);
  }
  const sorted=[...points].sort((a,b)=>a-b);
  return range=>range.split(',').some(part=>{
    const match=/^u\+([\da-f]{1,6})(?:-([\da-f]{1,6}))?$/i.exec(part.trim());
    const wildcard=/^u\+([\da-f]*\?+)$/i.exec(part.trim())?.[1];
    if(!match&&(!wildcard||wildcard.length>6))return true;
    const start=parseInt(match?.[1]??wildcard!.replace(/\?/g,'0'),16);
    const end=match?parseInt(match[2]??match[1]!,16):parseInt(wildcard!.replace(/\?/g,'f'),16);
    if(start>end||end>0x10ffff)return true;
    let left=0,right=sorted.length;
    while(left<right){
      const mid=(left+right)>>>1;
      if(sorted[mid]!<start)left=mid+1;else right=mid;
    }
    return left<sorted.length&&sorted[left]!<=end;
  });
}
