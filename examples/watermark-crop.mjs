import {capture} from 'comins-capture';

/** Browser-only invocation; importing this module does not access the DOM. */
export async function exportWatermarkedCrop(target, watermarkFile) {
  // .toolbar must be static ordinary HTML: flow-root, zero margins, and an
  // eligible block ancestor chain through target. Unsupported controls still fail.
  const snapshot = await capture(target, {exclude:['.toolbar']});
  try {
    const {width,height} = snapshot.meta.sourceRect;
    const crop = {x:0,y:0,width:width/2,height:height/2};
    const cleanBefore = await snapshot.toBlob({format:'png'});
    const text = await snapshot.toBlob({
      format:'png', crop,
      watermark:{kind:'text',text:'PREVIEW'},
    });
    // Supply a user-selected PNG/JPEG/WebP File (a native Blob), not a URL.
    const image = watermarkFile === undefined ? undefined : await snapshot.toBlob({
      format:'png', crop,
      watermark:{kind:'image',source:watermarkFile},
    });
    // Reuse the immutable snapshot with no module-added overlay or crop.
    const cleanAfter = await snapshot.toBlob({format:'png',watermark:null});
    return {cleanBefore,text,image,cleanAfter};
  } finally {
    snapshot.dispose();
  }
}
