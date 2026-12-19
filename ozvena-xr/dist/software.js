'use strict';
// Orthographic CPU renderer for devices without WebGL. Reuses all scene geometry, materials and textures.
const softwareDraw=(()=>{
 const T=THREE, rgb=new T.Color(), samples=new WeakMap(), coords=new WeakMap()
 const forward=new T.Matrix4(),normal=new T.Matrix3(),mvp=new T.Matrix4()
 let image,buffer,z,width,height,ctx
 function render(scene,camera,w,h){
  const k=Math.min(1.7,Math.sqrt(1000000/(w*h)))
  const W=Math.round(w*k),H=Math.round(h*k)
  if(width!==W||height!==H||ctx.canvas.width!==W||ctx.canvas.height!==H){
   width=W;height=H
   const c=document.getElementById('flat');c.width=W;c.height=H;ctx=c.getContext('2d')
   image=ctx.createImageData(W,H);buffer=image.data;z=new Float32Array(W*H)
  }
  buffer.fill(0);z.fill(Infinity)
  camera.updateMatrixWorld();scene.updateMatrixWorld()
  forward.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  const overlays=[]
  scene.traverseVisible(obj=>{
   if(obj.isMesh){if(obj.material.transparent)overlays.push(obj);else draw(obj)}
  })
  overlays.forEach(draw);ctx.putImageData(image,0,0)
 }
 function draw(obj){
  const g=obj.geometry,att=g.attributes,p=att.position.array,n=att.normal.array,col=att.color?.array,mat=obj.material,idx=g.index?.array
  const gl=mat.isMeshBasicMaterial,tex=mat.map,uv=att.uv?.array
  let src,tw,th
  if(tex){
    const c=tex.image;tw=c.width;th=c.height
    if(samples.get(tex)?.version!==tex.version)
      samples.set(tex,{version:tex.version,pixels:c.getContext('2d').getImageData(0,0,tw,th).data})
    src=samples.get(tex).pixels
  }
  if(!coords.has(g)){
    const base=new Float32Array(p.length)
    for(let i=0;i<p.length;i+=3){
      if(col)rgb.fromArray(col,i);else rgb.copy(mat.color)
      rgb.convertLinearToSRGB()
      base[i]=255*rgb.r;base[i+1]=255*rgb.g;base[i+2]=255*rgb.b
    }
    coords.set(g,[new Float32Array(p.length*2),base])
  }
  const [v,base]=coords.get(g)
  const b=mvp.multiplyMatrices(forward,obj.matrixWorld).elements,d=normal.getNormalMatrix(obj.matrixWorld).elements
  const halfW=width/2,halfH=height/2
  for(let i=0;i<p.length;i+=3){
    const x=p[i],y=p[i+1],q=p[i+2],j=i*2
    v[j]=(1+b[0]*x+b[4]*y+b[8]*q+b[12])*halfW
    v[j+1]=(1-b[1]*x-b[5]*y-b[9]*q-b[13])*halfH
    v[j+2]=b[2]*x+b[6]*y+b[10]*q+b[14]
    let light=1
    if(!gl){
      const nx=n[i],ny=n[i+1],nz=n[i+2]
      const a=d[0]*nx+d[3]*ny+d[6]*nz, b1=d[1]*nx+d[4]*ny+d[7]*nz, c=d[2]*nx+d[5]*ny+d[8]*nz
      light=.67+.17*b1+.19*Math.max(0,-a*.59+b1*.8+c*.18)+.067*Math.max(0,b1-c)
    }
    v[j+3]=base[i]*light;v[j+4]=base[i+1]*light;v[j+5]=base[i+2]*(light+(gl?0:.028))
  }
  const len=idx?idx.length:p.length/3, alpha=mat.opacity
  for(let i=0;i<len;i+=3){
   const a=idx?idx[i]*6:i*6,b=idx?idx[i+1]*6:a+6,c=idx?idx[i+2]*6:a+12
   const x0=v[a],y0=v[a+1],x1=v[b],y1=v[b+1],x2=v[c],y2=v[c+1]
   const dx1=x1-x0,dy1=y1-y0,dx2=x2-x0,dy2=y2-y0,det=dx1*dy2-dx2*dy1
   if(Math.abs(det)<.001||(det>=0&&mat.side===T.FrontSide))continue
   const minX=Math.max(Math.ceil(Math.min(x0,x1,x2)),0),maxX=Math.min(Math.max(x0,x1,x2),width-1)
   const minY=Math.max(Math.ceil(Math.min(y0,y1,y2)),0),maxY=Math.min(Math.max(y0,y1,y2),height-1)
   const sx=dy2/det,sy=-dx2/det,tx=-dy1/det,ty=dx1/det
   for(let y=minY;y<=maxY;y++){
    let u=(minX-x0)*sx+(y-y0)*sy,t=(minX-x0)*tx+(y-y0)*ty,offset=y*width+minX
    for(let x=minX;x<=maxX;x++,u+=sx,t+=tx,offset++){
     if(u<0||t<0||u+t>1)continue
     const f=1-u-t,D=v[a+2]*f+v[b+2]*u+v[c+2]*t
     if(D>=z[offset])continue
     let R,G,B,A=alpha
     if(tex){
       const U=uv[a/3]*f+uv[b/3]*u+uv[c/3]*t,V=uv[a/3+1]*f+uv[b/3+1]*u+uv[c/3+1]*t
       const at=(Math.round(U*(tw-1))+Math.round((1-V)*(th-1))*tw)*4
       R=src[at];G=src[at+1];B=src[at+2];A*=src[at+3]/255
     }else{
       R=v[a+3]*f+v[b+3]*u+v[c+3]*t;G=v[a+4]*f+v[b+4]*u+v[c+4]*t;B=v[a+5]*f+v[b+5]*u+v[c+5]*t
     }
     if(mat.depthWrite)z[offset]=D
     const o=offset*4
     if(A<.002)continue
     if(A<.999&&buffer[o+3]){
       const orig=(1-A)*buffer[o+3]/255,fin=A+orig
       R=(R*A+buffer[o]*orig)/fin;G=(G*A+buffer[o+1]*orig)/fin;B=(B*A+buffer[o+2]*orig)/fin;A=fin
     }
     buffer[o]=R;buffer[o+1]=G;buffer[o+2]=B;buffer[o+3]=A*255
    }
   }
  }
 }
 return render
})()
