import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=dirname(fileURLToPath(import.meta.url)),src=join(root,'src');
// Media in the static directory includes the GLB with its textures and skin.
const dest=resolve(process.argv[2]??join(root,'dist'));
const offline=process.argv[3];
const options={entryPoints:[join(src,'app.js')],bundle:true,format:'esm',minify:true,
  target:'es2022',charset:'utf8',legalComments:'inline',logLevel:'warning'};
await mkdir(dest,{recursive:true});
// Fingerprint each resource independently so UI edits can reuse the cached model.
const version=(url,data)=>url+'?v='+createHash('sha256').update(data).digest('hex').slice(0,16);
const [html,css,assets]=await Promise.all(['index.html','style.css','assets.js'].map(f=>readFile(join(src,f),'utf8')));
let mediaCode=assets,modelUrl,modelBytes;
for(const [,url] of assets.matchAll(/['"](\.\/media\/[^'"]+)['"]/g)){
  const bytes=await readFile(join(dest,url)), link=version(url,bytes);
  mediaCode=mediaCode.replace(url,link);
  if(url.endsWith('/cat.glb')){modelUrl=link;modelBytes=bytes.length}
}
const versioned={name:'versioned-media',setup(api){
  api.onLoad({filter:/[\\/]assets\.js$/},()=>({contents:mediaCode,loader:'js',resolveDir:src}));
}};
const runtime=await build({...options,write:false,plugins:[versioned]});
// The bundled shader sources include trailing indentation on blank lines.
const bundleText=result=>result.outputFiles[0].text.replace(/[ \t]+$/gm,'');
const code=bundleText(runtime);
const page=html.replace('./app.js',version('./app.js',code)).replace('./style.css',version('./style.css',css))
  .replace('</head>',`  <link rel="preload" as="fetch" href="${modelUrl}" crossorigin>\n</head>`)
  .replace('id="loading"',`id="loading" data-bytes="${modelBytes}"`);
await Promise.all([['app.js',code],['style.css',css],['index.html',page]].map(([f,data])=>writeFile(join(dest,f),data)));
if(offline){
  const mime={'.webp':'image/webp','.jpg':'image/jpeg','.glb':'model/gltf-binary','.hdr':'application/octet-stream'};
  const embedded={name:'embed-media',setup(api){
    api.onLoad({filter:/[\\/]assets\.js$/},async({path})=>{
      let contents=await readFile(path,'utf8');
      for(const [literal,url] of [...contents.matchAll(/['"](\.\/media\/[^'"]+)['"]/g)]){
        const type=mime[extname(url)];
        if(!type)throw Error('Unknown asset type: '+basename(url));
        const bytes=await readFile(join(dest,url));
        contents=contents.replace(literal,()=>JSON.stringify('data:'+type+';base64,'+bytes.toString('base64')));
      }
      return {contents,loader:'js',resolveDir:src};
    });
  }};
  const bundle=await build({...options,write:false,plugins:[embedded]});
  const js=bundleText(bundle).replace(/<\/script/gi,'<\\/script');
  const doc=html.replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+css+'</style>')
    .replace('<script type="module" src="./app.js"></script>',()=>'<script type="module">'+js+'</script>');
  await writeFile(offline,doc);
}
