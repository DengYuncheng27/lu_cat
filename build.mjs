import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assets} from './src/assets.js';

const root=dirname(fileURLToPath(import.meta.url)),src=join(root,'src');
const dest=resolve(process.argv[2]??join(root,'dist'));
const offline=process.argv[3];
await mkdir(dest,{recursive:true});

// A fresh checkout gets an independent procedural cat. Never fetch the live model.
const media={},urls={},files={...assets};
const version=(url,data)=>url+'?v='+createHash('sha256').update(data).digest('hex').slice(0,16);
for(const [key,url] of Object.entries(assets)){
  try{media[key]=await readFile(join(dest,url))}
  catch(error){
    if(!['cat','touch'].includes(key)||error.code!=='ENOENT')throw error;
    continue;
  }
  urls[key]=version(url,media[key]);
}
const demo=!media.cat||!media.touch;
if(demo)for(const key of ['cat','touch']){
  delete media[key];delete urls[key];
}
// Only the light renderer requests these. A public checkout uses Sesame's
// frames, while the production frames stay with the two local models.
for(const key of ['front','side','rear','overhead','face','hits']){
  files[key]='./media/'+(demo?'sesame':'afternoon')+'-'+key+'.webp';
  media[key]=await readFile(join(dest,files[key]));
  urls[key]=version(files[key],media[key]);
}
async function bundle(resources){
  const plugin={name:'media',setup(api){
    api.onLoad({filter:/[\\/]assets\.js$/},()=>({contents:'export const assets='+JSON.stringify(resources)}));
  }};
  const result=await build({
    entryPoints:[join(src,'app.js')],bundle:true,format:'esm',minify:true,write:false,
    target:'es2022',charset:'utf8',legalComments:'inline',logLevel:'warning',
    loader:{'.mp3':'binary'},
    define:{__DEMO_CAT__:String(demo)},plugins:[plugin]
  });
  return result.outputFiles[0].text.replace(/[ \t]+$/gm,'');
}
const [template,css,code]=await Promise.all([readFile(join(src,'index.html'),'utf8'),readFile(join(src,'style.css'),'utf8'),bundle(urls)]);
const html=demo?template.replaceAll('午后','芝麻').replaceAll('橘猫','奶牛猫'):template;
let page=html.replace('./app.js',version('./app.js',code)).replace('./style.css',version('./style.css',css));
if(!demo){
  // The scene starts both downloads together once WebGL 2 is available.
  page=page.replace('id="loading"',`id="loading" data-bytes="${media.cat.length+media.touch.length}"`);
}
await Promise.all([['app.js',code],['style.css',css],['index.html',page]].map(([f,data])=>writeFile(join(dest,f),data)));
if(offline){
  const mime={'.webp':'image/webp','.jpg':'image/jpeg','.glb':'model/gltf-binary','.hdr':'application/octet-stream'};
  const inline={};
  for(const [key,data] of Object.entries(media)){
    const type=mime[extname(files[key])];
    if(!type)throw Error('Unknown media type: '+key);
    inline[key]='data:'+type+';base64,'+data.toString('base64');
  }
  const js=(await bundle(inline)).replace(/<\/script/gi,'<\\/script');
  const doc=html.replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+css+'</style>')
    .replace('<script type="module" src="./app.js"></script>',()=>'<script type="module">'+js+'</script>');
  await writeFile(offline,doc);
}
console.log(demo?'Built demo · 芝麻':'Built website · 午后');
