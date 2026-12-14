import {build} from 'esbuild';
import {copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {basename,dirname,extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=dirname(fileURLToPath(import.meta.url)),src=join(root,'src');
// Media in the static directory includes the GLB with its textures and skin.
const dest=resolve(process.argv[2]??join(root,'dist'));
const offline=process.argv[3];
const options={entryPoints:[join(src,'app.js')],bundle:true,format:'esm',minify:true,
  target:'es2022',charset:'utf8',legalComments:'inline',logLevel:'warning'};
await mkdir(dest,{recursive:true});
const runtime=await build({...options,write:false});
// The bundled shader sources include trailing indentation on blank lines.
const bundleText=result=>result.outputFiles[0].text.replace(/[ \t]+$/gm,'');
await writeFile(join(dest,'app.js'),bundleText(runtime));
await Promise.all(['index.html','style.css'].map(key=>copyFile(join(src,key),join(dest,key))));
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
  const [html,css,bundle]=await Promise.all([readFile(join(src,'index.html'),'utf8'),readFile(join(src,'style.css'),'utf8'),
    build({...options,write:false,plugins:[embedded]})]);
  const js=bundleText(bundle).replace(/<\/script/gi,'<\\/script');
  const doc=html.replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+css+'</style>')
    .replace('<script type="module" src="./app.js"></script>',()=>'<script type="module">'+js+'</script>');
  await writeFile(offline,doc);
}
