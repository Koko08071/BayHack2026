import {chromium} from 'playwright-core'
import assert from 'node:assert/strict'
import path from 'node:path'
import {mkdirSync} from 'node:fs'
mkdirSync('release/previews',{recursive:true})
const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||'C:/Program Files/Google/Chrome/Application/chrome.exe'})
try {
const page=await browser.newPage({viewport:{width:393,height:820},isMobile:true,hasTouch:true})
const errors=[]
page.on('pageerror',e=>errors.push(String(e)))
const origin='https://appassets.androidplatform.net'
await page.route('**/*',r=>{
 const u=new URL(r.request().url())
 if(u.origin!==origin)return r.abort()
 return r.fulfill({path:path.resolve('dist','.'+u.pathname)})
})
await page.goto(origin+'/index.html')
async function screenshot(name){
 await page.waitForTimeout(650)
 await page.screenshot({path:'release/previews/'+name+'.png'})
}
const drawings=page.locator('#panel-drawings')
const mine=page.locator('#panel-mine')
await drawings.locator('.lib-featured').waitFor({timeout:5000})
assert.equal(await drawings.locator('.lib-card').count(),8)
await screenshot('lib-index')
const search=drawings.locator('input')
await search.fill('19507D')
assert.equal(await drawings.locator('.lib-card').count(),1)
await search.fill('测试空结果')
await drawings.getByText('查看全部图纸').click()
await drawings.locator('[data-model="tractor"] .lib-fav').click()
await drawings.locator('[data-model="snowman"] .lib-open').click()
await page.waitForSelector('.pk-back',{timeout:3500})
await page.locator('.pk-back').click()
await page.locator('#tab-mine').click()
await mine.locator('.lib-rows').waitFor()
assert.equal(await mine.locator('.lib-card').count(),4)
await mine.locator('[data-model="tractor"] .lib-fav').click()
await screenshot('lib-saved')
await mine.getByRole('button',{name:/最近打开/}).click()
assert.equal(await mine.locator('.lib-card').count(),1)
await mine.getByRole('button',{name:/切换网格/}).click()
await page.reload()
await mine.locator('.lib-rows').waitFor()
assert.equal(await mine.locator('.lib-card').count(),3)
await mine.getByRole('button',{name:/最近打开/}).click()
assert.equal(await mine.locator('.lib-card').count(),1)
await page.locator('#tab-drawings').click()
await page.setViewportSize({width:320,height:580})
await screenshot('lib-small')
for (const size of [[320,580],[360,740],[393,850],[430,932]]){
 await page.setViewportSize({width:size[0],height:size[1]})
 await page.waitForTimeout(200)
 assert.ok(await drawings.evaluate(e=>e.scrollWidth<=e.clientWidth+1 && [...e.querySelectorAll('.lib-card')].every(c=>c.scrollWidth<=c.clientWidth+1)),size.join('x'))
}
assert.deepEqual(errors,[])
console.log('Library search, switch, favorites, history, persistence, 4 screen sizes OK')
}finally{await browser.close()}
