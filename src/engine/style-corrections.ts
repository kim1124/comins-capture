const number=(value:string)=>parseFloat(value)||0;
/** Caption boxes of a table, including those inside display:contents wrappers. */
function captionStyles(parent:Element,view:Window):CSSStyleDeclaration[] {
  return Array.from(parent.children).flatMap(child=>{
    const style=view.getComputedStyle(child);
    return style.display==='table-caption'?[style]:style.display==='contents'?captionStyles(child,view):[];
  });
}
const SIDES=['top','right','bottom','left'] as const;
/**
 * Restores source rendering that copied computed values change. Sets inline styles on the
 * clone only; the engine writes the computed values to generated classes.
 */
export function correctClonedStyle(source:HTMLElement,clone:HTMLElement):void {
  const view=source.ownerDocument.defaultView!,style=view.getComputedStyle(source),{display}=style;
  if(display==='table'||display==='inline-table'){
    // The computed table size includes its captions, but the property sizes only the grid below them.
    const vertical=style.writingMode.startsWith('vertical')||style.writingMode.startsWith('sideways');
    const [size,start,end]=vertical?['width','left','right'] as const:['height','top','bottom'] as const;
    let captions=0;
    for(const caption of captionStyles(source,view)){
      const read=(name:string)=>number(caption.getPropertyValue(name));
      captions+=read(size)+read(`margin-${start}`)+read(`margin-${end}`);
      if(caption.boxSizing!=='border-box')captions+=read(`padding-${start}`)+read(`padding-${end}`)+read(`border-${start}-width`)+read(`border-${end}-width`);
    }
    // The engine can repeat the size as a minimum. The computed size already includes the source minimum.
    if(captions)for(const name of [size,`min-${size}`])clone.style.setProperty(name,`${Math.max(0,number(style.getPropertyValue(size))-captions)}px`);
  }
  // The engine omits container-type. Keep its independent formatting context, which stops margins
  // from collapsing through the box; other display types and scroll containers already establish one.
  // Skipping scroll containers also keeps their scrollbar rules with [style] conditions unchanged.
  if(/size/.test(style.getPropertyValue('container-type'))&&/^(?:visible|clip)$/.test(style.overflowY)){
    if(display==='block')clone.style.setProperty('display','flow-root');
    // WebKit ignores "flow-root list-item". A set align-content has the same effect and keeps the marker.
    else if(display==='list-item'&&style.alignContent==='normal')clone.style.setProperty('align-content','start');
  }
  // An image never scrolls, so a browser may skip these contents in the output. Keep the containment
  // that the value implies; skipped contents already have the placeholder size as computed size.
  if(style.getPropertyValue('content-visibility')==='auto'){
    clone.style.setProperty('content-visibility','visible');
    const contain=style.getPropertyValue('contain');
    clone.style.setProperty('contain',/(?:^|\s)(?:size|strict)(?:\s|$)/.test(contain)?'strict':contain.includes('inline-size')?'inline-size layout style paint':'content');
  }
  correctBorderColors(style,clone);
}
/**
 * Chromium paints 3D borders with currentcolor lighter than with the same explicit color, and the
 * computed value does not tell them apart. Equal colors are treated as currentcolor, the default.
 */
export function correctBorderColors(style:CSSStyleDeclaration,clone:HTMLElement):void {
  for(const side of SIDES)if(/^(?:inset|outset|groove|ridge)$/.test(style.getPropertyValue(`border-${side}-style`))&&style.getPropertyValue(`border-${side}-color`)===style.color)clone.style.setProperty(`border-${side}-color`,'currentcolor');
}
