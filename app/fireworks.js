// A single transparent surface for the entire overlay. No idle frame loop.
const fireworks=(()=>{
  const canvas=document.querySelector('canvas')
  const ctx=canvas.getContext('2d')
  const palette=['#ffe584','#ff97c6','#abf8ff','#bb9bff','#ffac64']
  let frame=0,start=0,bursts=[]
  function stop(){
    cancelAnimationFrame(frame)
    frame=0
    bursts=[]
    ctx.clearRect(0,0,canvas.width,canvas.height)
    canvas.hidden=true
  }
  function star(x,y,r,color){
    ctx.fillStyle=color
    ctx.beginPath()
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,k=i%2?r*.26:r
      ctx.lineTo(x+Math.cos(a)*k,y+Math.sin(a)*k*1.3)
    }
    ctx.fill()
  }
  function paint(now){
    const t=(now-start)/1000
    if(t>2.55){stop();return}
    const w=innerWidth,h=innerHeight,d=Math.min(devicePixelRatio,2)
    if(!w||!h){stop();return}
    if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
      canvas.width=Math.round(w*d)
      canvas.height=Math.round(h*d)
    }
    ctx.setTransform(d,0,0,d,0,0)
    ctx.clearRect(0,0,w,h)
    ctx.lineCap='round'
    const unit=Math.min(w,h)
    for(const b of bursts){
      const age=t-b.delay
      if(age<0||age>1.63)continue
      const x=b.x*w,y=b.y*h
      if(age<.42){
        const tip=1-(1-age/.42)**2
        const trail=Math.max(0,tip-.32)
        const point=p=>[x+(b.x-.5)*w*.36*(1-p),h-(h-y)*p]
        const head=point(tip),tail=point(trail)
        const gradient=ctx.createLinearGradient(...tail,...head)
        gradient.addColorStop(0,'transparent')
        gradient.addColorStop(1,b.color)
        ctx.globalAlpha=.9
        ctx.strokeStyle=gradient
        ctx.lineWidth=2.5
        ctx.beginPath();ctx.moveTo(...tail);ctx.lineTo(...head);ctx.stroke()
        star(...head,5,'#fff4b5')
        continue
      }
      const u=age-.42
      const radius=unit*b.scale
      const glow=ctx.createRadialGradient(x,y,0,x,y,radius*.75)
      glow.addColorStop(0,b.color);glow.addColorStop(1,'transparent')
      ctx.globalAlpha=.32*Math.max(0,1-u*2)
      ctx.fillStyle=glow
      ctx.fillRect(x-radius,y-radius,radius*2,radius*2)
      for(const p of b.particles){
        if(u>p.life)continue
        const pos=s=>{
          const r=radius*(1-Math.exp(-3.5*s))*p.speed
          return [x+r*p.dx,y+r*p.dy+unit*.21*s*s]
        }
        const head=pos(u)
        ctx.globalAlpha=Math.min(.95,(1-u/p.life)*1.6)
        ctx.strokeStyle=p.color
        ctx.lineWidth=p.width
        ctx.beginPath();ctx.moveTo(...pos(Math.max(0,u-.085)));ctx.lineTo(...head);ctx.stroke()
        if(p.star)star(...head,2+2*Math.cos(14*u+p.dy*5),p.color)
      }
    }
    frame=requestAnimationFrame(paint)
  }
  function play(count,demo){
    if(frame&&!demo)return
    stop()
    const points=[[.19,.32,0,.27],[.82,.43,.22,.3],[.52,.6,.52,.32],[.68,.24,.8,.25]]
    bursts=points.slice(0,count>=10?4:3).map(([x,y,delay,scale],i)=>({
      x,y,delay,scale,color:palette[i],
      particles:Array.from({length:36},(_,n)=>{
        const a=n*Math.PI/18+Math.random()*.08
        return {dx:Math.cos(a),dy:Math.sin(a),speed:.45+Math.random()*.65,
          width:1+Math.random()*1.6,life:.62+Math.random()*.56,star:n%3===0,
          color:n%5===0?'#fffbd6':palette[(i+n%2)%palette.length]}
      })
    }))
    start=performance.now()
    canvas.hidden=false
    frame=requestAnimationFrame(paint)
  }
  return {play,stop}
})()
