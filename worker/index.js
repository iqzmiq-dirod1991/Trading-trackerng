const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
export default {
 async fetch(request,env){
  const url=new URL(request.url);
  if(request.method==="OPTIONS")return new Response(null,{headers:cors});
  if(url.pathname==="/health")return json({ok:true,service:"Crypto Flow Central Bridge",routes:["/market/api/v3/ticker/24hr","/market/api/v3/klines","/market/api/v3/depth","/market/api/v3/aggTrades","/whales","/chat"]});
  if(url.pathname.startsWith("/market/api/v3/")&&request.method==="GET"){
   const endpoint=url.pathname.slice("/market/api/v3/".length);
   const allowed=new Set(["ticker/24hr","klines","depth","aggTrades"]);
   if(!allowed.has(endpoint))return json({error:"Market endpoint is not allowed"},404);
   const rawSymbol=(url.searchParams.get("symbol")||"BTCUSDT").toUpperCase();
   const instId=rawSymbol.includes("-")?rawSymbol:rawSymbol.endsWith("USDT")?rawSymbol.slice(0,-4)+"-USDT":rawSymbol.endsWith("USDC")?rawSymbol.slice(0,-4)+"-USDC":rawSymbol;
   const symbol=instId.replace("-","");
   const limit=Math.min(Math.max(Number(url.searchParams.get("limit")||"100"),1),200);
   const now=Date.now();
   try{
    let path="/api/v5/market/ticker";
    const params=new URLSearchParams({instId});
    if(endpoint==="klines"){
     path="/api/v5/market/candles";params.set("bar",url.searchParams.get("interval")||"1m");params.set("limit",String(Math.min(limit,300)));
    }else if(endpoint==="depth"){
     path="/api/v5/market/books";params.set("sz",String(Math.min(limit,400)));
    }else if(endpoint==="aggTrades"){
     path="/api/v5/market/trades";params.set("limit",String(Math.min(limit,500)));
    }
    const okx=await fetch("https://www.okx.com"+path+"?"+params.toString(),{headers:{"Accept":"application/json","User-Agent":"Mozilla/5.0 Crypto-Flow-Bridge/1.0"},cf:{cacheTtl:3,cacheEverything:true}});
    const payload=await okx.json();
    if(okx.ok&&payload.code==="0"){
     const rows=payload.data||[];let result;
     if(endpoint==="ticker/24hr"){
      const t=rows[0];if(!t)return json({error:"No ticker data returned by OKX",instrument:instId},404);
      const last=Number(t.last),open=Number(t.open24h),change=last-open;
      result={symbol:rawSymbol,priceChange:change.toFixed(8),priceChangePercent:(open?change/open*100:0).toFixed(8),weightedAvgPrice:t.open24h,prevClosePrice:t.open24h,lastPrice:t.last,lastQty:t.lastSz,bidPrice:t.bidPx,bidQty:t.bidSz,askPrice:t.askPx,askQty:t.askSz,openPrice:t.open24h,highPrice:t.high24h,lowPrice:t.low24h,volume:t.vol24h,quoteVolume:t.volCcy24h,openTime:now-86400000,closeTime:now,firstId:0,lastId:0,count:0};
     }else if(endpoint==="klines"){
      result=rows.slice().reverse().map(k=>[Number(k[0]),k[1],k[2],k[3],k[4],k[5],Number(k[0])+59999,k[7]||k[6],0,k[5],k[7]||k[6],"0"]);
     }else if(endpoint==="depth"){
      const b=rows[0]||{};result={lastUpdateId:Number(b.ts||now),bids:(b.bids||[]).map(x=>[x[0],x[1]]),asks:(b.asks||[]).map(x=>[x[0],x[1]]),E:Number(b.ts||now),T:Number(b.ts||now)};
     }else{
      result=rows.slice().reverse().map(t=>({a:Number(t.tradeId),p:t.px,q:t.sz,f:Number(t.tradeId),l:Number(t.tradeId),T:Number(t.ts),m:t.side==="sell",M:true}));
     }
     return new Response(JSON.stringify(result),{status:200,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=3","X-Crypto-Flow-Bridge":"okx"}});
    }
    const okxError={status:okx.status,code:payload.code||"unknown",message:payload.msg||"OKX request failed"};
    const bybitParams=new URLSearchParams({category:"spot",symbol});
    let bybitPath="/v5/market/tickers";
    if(endpoint==="klines"){
     bybitPath="/v5/market/kline";
     const intervals={"1m":"1","3m":"3","5m":"5","15m":"15","30m":"30","1h":"60","2h":"120","4h":"240","6h":"360","12h":"720","1d":"D","1w":"W","1M":"M"};
     bybitParams.set("interval",intervals[url.searchParams.get("interval")||"1m"]||"1");bybitParams.set("limit",String(Math.min(limit,1000)));
    }else if(endpoint==="depth"){
     bybitPath="/v5/market/orderbook";bybitParams.set("limit",String(Math.min(limit,200)));
    }else if(endpoint==="aggTrades"){
     bybitPath="/v5/market/recent-trade";bybitParams.set("limit",String(Math.min(limit,1000)));
    }
    const bybit=await fetch("https://api.bybit.com"+bybitPath+"?"+bybitParams.toString(),{headers:{"Accept":"application/json","User-Agent":"Mozilla/5.0 Crypto-Flow-Bridge/1.0"},cf:{cacheTtl:3,cacheEverything:true}});
    const bp=await bybit.json();
    if(!bybit.ok||bp.retCode!==0)return json({error:"Both market providers failed",okx:okxError,bybit:{status:bybit.status,code:bp.retCode,message:bp.retMsg||"Bybit request failed"}},502);
    const rows=bp.result?.list||[];let result;
    if(endpoint==="ticker/24hr"){
     const t=rows[0];if(!t)return json({error:"No ticker data returned by Bybit",symbol},404);
     const last=Number(t.lastPrice),change=Number(t.price24hPcnt)*100;
     result={symbol:rawSymbol,priceChange:(last-Number(t.prevPrice24h)).toFixed(8),priceChangePercent:change.toFixed(8),weightedAvgPrice:t.prevPrice24h,prevClosePrice:t.prevPrice24h,lastPrice:t.lastPrice,lastQty:t.lastSize,bidPrice:t.bid1Price,bidQty:t.bid1Size,askPrice:t.ask1Price,askQty:t.ask1Size,openPrice:t.prevPrice24h,highPrice:t.highPrice24h,lowPrice:t.lowPrice24h,volume:t.volume24h,quoteVolume:t.turnover24h,openTime:now-86400000,closeTime:now,firstId:0,lastId:0,count:0};
    }else if(endpoint==="klines"){
     result=rows.slice().reverse().map(k=>[Number(k[0]),k[1],k[2],k[3],k[4],k[5],Number(k[0])+59999,k[6]||"0",0,k[5],k[6]||"0","0"]);
    }else if(endpoint==="depth"){
     const b=bp.result||{};result={lastUpdateId:Number(b.ts||now),bids:(b.b||[]).map(x=>[x[0],x[1]]),asks:(b.a||[]).map(x=>[x[0],x[1]]),E:Number(b.ts||now),T:Number(b.ts||now)};
    }else{
     result=rows.slice().reverse().map(t=>({a:Number(t.execId)||0,p:t.price,q:t.size,f:Number(t.execId)||0,l:Number(t.execId)||0,T:Number(t.time),m:t.side==="Sell",M:true}));
    }
    return new Response(JSON.stringify(result),{status:200,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"public, max-age=3","X-Crypto-Flow-Bridge":"bybit-fallback"}});
   }catch(error){return json({error:"Market providers unavailable",detail:error.message,symbol},502)}
  }

  if(url.pathname==="/whales"&&request.method==="GET"){
   const items=[],sources=[],checks={};
   const add=(chain,asset,amount,hash,note,blockTime=null)=>items.push({chain,asset,amount:Number(amount).toFixed(asset==="BTC"?4:asset==="ETH"?3:2),hash,note,blockTime});
   // Bitcoin: pending mempool transactions. Gross outputs are not a unique wallet transfer.
   try{
    const r=await fetch("https://mempool.space/api/mempool/recent");
    if(!r.ok)throw Error("HTTP "+r.status);
    const ids=await r.json();
    const txs=await Promise.all((ids||[]).slice(0,25).map(x=>fetch("https://mempool.space/api/tx/"+x.txid).then(z=>z.ok?z.json():null).catch(()=>null)));
    let found=0;
    for(const tx of txs){if(!tx)continue;const btc=(tx.vout||[]).reduce((s,o)=>s+Number(o.value||0),0)/1e8;if(btc>=25){add("Bitcoin","BTC",btc,tx.txid,"تحويل معلّق كبير؛ مجموع المخرجات الإجمالي وقد يشمل الفكة");found++}}
    sources.push("BTC mempool.space: OK · "+found+" large pending");
    checks.BTC={ok:true,scanned:txs.filter(Boolean).length,threshold:"25 BTC gross outputs"};
   }catch(e){sources.push("BTC unavailable: "+e.message);checks.BTC={ok:false,error:e.message}}
   // Ethereum: try Blockscout first, then public JSON-RPC latest block.
   try{
    let found=0,provider="Blockscout";
    try{
     const r=await fetch("https://eth.blockscout.com/api/v2/transactions",{headers:{accept:"application/json"}});
     if(!r.ok)throw Error("HTTP "+r.status);
     const data=await r.json();
     for(const tx of (data.items||[])){const eth=Number(tx.value||0)/1e18;if(eth>=100){add("Ethereum","ETH",eth,tx.hash,"تحويل حديث؛ القيمة الأصلية فقط");found++}}
    }catch(first){
     provider="public Ethereum RPC fallback";
     const rpcUrls=["https://ethereum-rpc.publicnode.com","https://eth.llamarpc.com"];
     let lastError=first.message,block=null;
     for(const rpc of rpcUrls){try{
      const rr=await fetch(rpc,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"eth_getBlockByNumber",params:["latest",true]})});
      const jj=await rr.json();if(!rr.ok||jj.error||!jj.result)throw Error(jj.error?.message||"HTTP "+rr.status);
      block=jj.result;break;
     }catch(e){lastError=e.message}}
     if(!block)throw Error("Blockscout "+first.message+"; RPC "+lastError);
     for(const tx of (block.transactions||[])){const eth=Number(BigInt(tx.value||"0x0"))/1e18;if(eth>=100){add("Ethereum","ETH",eth,tx.hash,"تحويل في أحدث كتلة؛ القيمة الأصلية فقط",parseInt(block.timestamp,16)*1000);found++}}
    }
    sources.push("ETH "+provider+": OK · "+found+" large transfers");
    checks.ETH={ok:true,provider,largeTransfers:found,threshold:"100 ETH"};
   }catch(e){sources.push("ETH unavailable: "+e.message);checks.ETH={ok:false,error:e.message}}
   // Solana: public RPC latest confirmed block; native SystemProgram transfers only.
   try{
    const rpc=env.SOLANA_RPC_URL||"https://api.mainnet-beta.solana.com";
    const call=async(method,params)=>{const r=await fetch(rpc,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method,params})});const j=await r.json();if(!r.ok||j.error)throw Error(j.error?.message||"HTTP "+r.status);return j.result};
    const slot=await call("getSlot",[{commitment:"confirmed"}]);
    const block=await call("getBlock",[slot,{encoding:"jsonParsed",transactionDetails:"full",rewards:false,commitment:"confirmed",maxSupportedTransactionVersion:0}]);
    let found=0,scanned=0;
    for(const tx of (block?.transactions||[])){scanned++;const sig=tx.transaction?.signatures?.[0];for(const ix of (tx.transaction?.message?.instructions||[])){const parsed=ix.parsed;if(ix.program==="system"&&parsed?.type==="transfer"){const sol=Number(parsed.info?.lamports||0)/1e9;if(sol>=1000){add("Solana","SOL",sol,sig,"تحويل SOL أصلي في أحدث كتلة؛ لا يحدد هوية المالك",Number(block.blockTime||0)*1000);found++}}}}
    sources.push("SOL public RPC: OK · "+found+" large native transfers in latest block");
    checks.SOL={ok:true,provider:env.SOLANA_RPC_URL?"configured RPC":"public Solana RPC",slot,scannedTransactions:scanned,largeTransfers:found,threshold:"1,000 SOL native transfers only"};
   }catch(e){sources.push("SOL unavailable: "+e.message);checks.SOL={ok:false,error:e.message}}
   return json({items:items.sort((a,b)=>Number(b.amount)-Number(a.amount)).slice(0,50),sources,checks,generatedAt:new Date().toISOString(),limitations:["BTC amount is gross transaction outputs and may include change.","ETH scans the latest block only on RPC fallback.","SOL scans one latest confirmed block and native SOL transfers only; SPL token transfers are not included.","Large transfers do not prove exchange inflows/outflows, buying, selling, or whale identity."]});
  }
  if(url.pathname==="/chat"&&request.method==="POST"){
   if(!env.OPENAI_API_KEY)return json({error:"OPENAI_API_KEY secret is not configured in Cloudflare Worker."},503);
   let body;try{body=await request.json()}catch{return json({error:"Invalid JSON body"},400)}
   const message=String(body.message||"").slice(0,4000);if(!message)return json({error:"Message is required"},400);
   const system="أنت وكيل تحليل سوق ضمن تطبيق Crypto Flow. أجب بالعربية الواضحة وباختصار ودقة. استخدم فقط سياق السوق المرفق كبيانات لحظية، وميّز بين البيانات الفعلية والاستنتاج. لا تخترع أسعاراً أو تدفقات أو هويات حيتان. وضّح أن دفتر الأوامر لقطة قابلة للسحب، وأن التحويل الكبير لا يثبت شراء أو بيع. إذا نقصت البيانات فقل ذلك صراحة. لا تقدم ضمانات أو أوامر تداول مؤكدة. عند طلب تحليل اذكر الإشارة والأدلة والمخاطر وما الذي يبطل الفكرة.";
   const upstream=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{"Authorization":"Bearer "+env.OPENAI_API_KEY,"Content-Type":"application/json"},body:JSON.stringify({model:env.OPENAI_MODEL||"gpt-4o-mini",temperature:0.2,messages:[{role:"system",content:system},{role:"user",content:"سياق التطبيق الحالي (JSON): "+JSON.stringify(body.context||{})+"\n\nسؤال المستخدم: "+message}]})});
   const result=await upstream.json();if(!upstream.ok)return json({error:result.error?.message||"AI provider request failed"},502);
   return json({reply:result.choices?.[0]?.message?.content||"لم يصل رد نصي من النموذج."});
  }
  return json({error:"Not found"},404);
 }
};
