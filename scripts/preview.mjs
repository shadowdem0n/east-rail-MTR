import http from 'node:http';
import worker from '../dist/server/index.js';
const port=Number(process.env.PORT||3000);
http.createServer(async (req,res)=>{
 try{const data=await worker.fetch(new Request('http://localhost:'+port+req.url,{method:req.method}));res.writeHead(data.status,Object.fromEntries(data.headers));res.end(Buffer.from(await data.arrayBuffer()));}
 catch(e){console.error(e);res.writeHead(500);res.end('error')}
}).listen(port,'0.0.0.0');
