const languages = ['zh-CN','zh-TW','en']
const strings = {
  title: ['冰？冰冰冰！','冰？冰冰冰！','Soft Serve'],
  language: ['语言','語言','Language'],
  auto: ['跟随系统','跟隨系統','System default'],
  cone: ['三维甜筒','立體甜筒','3D ice cream cone'],
  guide: ['把手机当作手中的甜筒\n按住出料，轻轻画圈','把手機當作手中的甜筒\n按住擠出，輕輕畫圈','Hold your phone like a cone.\nHold to pour and circle gently.'],
  start: ['开始制作','開始製作','Start'],
  wait: ['等待授权…','等待授權…','Please wait…'],
  steady: ['握稳手机，正在校准','握穩手機，正在校準','Hold still while we calibrate.'],
  upright: ['请竖起手机再握稳','請直立握穩手機','Hold your phone upright and still.'],
  initial: ['正在校准，请竖直握稳手机约一秒','正在校準，請直立握穩手機約一秒','Hold your phone upright for a second to calibrate.'],
  aimRotation: ['按下定中心，轻转手腕画圈','按下定中心，輕轉手腕畫圈','Turn your wrist in a circle and hold to pour.'],
  aim: ['按住下方按钮，用手机轻轻画圈','按住下方按鈕，用手機輕輕畫圈','Hold to pour and move your phone in circles.'],
  manual: ['按住出料键拖动画圈，松开暂停','按住擠出鍵拖曳畫圈，放開暫停','Hold the button and drag in circles.'],
  reset: ['校准','校準','Reset'],
  recenter: ['重新校准视角','重新校準視角','Recalibrate view'],
  hold: ['按住出料','按住擠出','Hold to pour'],
  release: ['松开暂停','放開暫停','Lift to pause'],
  finish: ['完成','完成','Done'],
  back: ['返回','返回','Back'],
  home: ['回到首页','回到首頁','Home'],
  homeTab: ['首页','首頁','Home'],
  restart: ['再做一支','再做一支','Make another'],
  resume: ['按住继续','按住繼續','Hold to resume'],
  missed: ['没接住，移回筒口再试试','沒接住，移回筒口再試試','Move the cone under the stream and try again.'],
  fit: ['重置视角','重設視角','Reset view'],
  inspect: ['拖动旋转 · 双指缩放 · 轻点隐藏界面','拖曳旋轉 · 雙指縮放 · 輕點隱藏介面','Drag to rotate · Pinch to zoom · Tap to hide controls'],
  share: ['保存与分享','儲存與分享','Save & share'],
  artwork: ['我的作品','我的作品','My creation'],
  close: ['关闭预览','關閉預覽','Close preview'],
  alt: ['成品图和游戏二维码','成品圖和遊戲 QR Code','My cone and a QR code to play'],
  scan: ['扫码，也来做一支','掃碼，也來做一支','Scan to make your own'],
  photo: ['正在生成图片…','正在產生圖片…','Making your image…'],
  photoError: ['图片生成失败，请关闭后重试','圖片產生失敗，請關閉後重試','Couldn’t make your image. Close and retry.'],
  sourceTest: ['小票保存测试','小票儲存測試','Receipt saving test'],
  temporaryImage: ['临时链接','臨時連結','Temporary link'],
  inlineImage: ['内嵌图片','內嵌圖片','Embedded image'],
  testSave: ['分别试试下载和长按小票，再切换方式对比。','分別試試下載和長按小票，再切換方式比較。','Try downloading and holding the receipt, then switch to compare.'],
  inlineError: ['无法加载内嵌图片，已切回 A。','無法載入內嵌圖片，已切回 A。','Couldn’t load the image. Switched back to A.'],
  saveHint: ['下载到文件，或长按图片选择「存储图像」','下載到檔案，或長按圖片選擇「儲存影像」','Download to files, or press and hold the image to save it.'],
  shareError: ['无法打开分享面板，可以试试下载','無法開啟分享選單，可以試試下載','Sharing unavailable. Try downloading instead.'],
  sharePhoto: ['分享图片','分享圖片','Share'],
  pressReceipt: ['长按上方小票','長按上方小票','Hold the receipt'],
  pressOptions: ['发给朋友或保存到相册','傳給朋友或儲存到相簿','Send to a friend or save to Photos'],
  moreWays: ['更多方式','更多方式','More'],
  systemShare: ['系统分享','系統分享','System share'],
  downloadPhoto: ['下载图片','下載圖片','Download'],
  makeMovie: ['制作 10 秒影片','製作 10 秒影片','Make a 10s video'],
  format: ['作品格式','作品格式','Format'],
  imageTab: ['成品小票','成品小票','Receipt'],
  angleLabel: ['收尖方向','收尖方向','Tip angle'],
  plain: ['白底黑字','白底黑字','Black text'],
  reverse: ['黑底白字','黑底白字','White text'],
  videoTab: ['10 秒影片','10 秒影片','10s video'],
  video: ['制作过程','製作過程','How I made it'],
  encoding: ['正在制作影片，请保持页面打开','正在製作影片，請保持頁面開啟','Making your video. Keep this page open.'],
  movieError: ['影片制作失败，仍可下载或分享图片','影片製作失敗，仍可下載或分享圖片','Couldn’t make the video. Your image is still available.'],
  unsupported: ['当前浏览器无法生成 MP4，可继续保存图片','目前瀏覽器無法製作 MP4，可繼續儲存圖片','MP4 unavailable in this browser. You can still save the image.'],
  downloadMovie: ['下载影片','下載影片','Download'],
  shareMovie: ['分享影片','分享影片','Share']
}

let index = 0
export const t = key => strings[key][index]

// Compact punctuation is for display only. Tabs, accessible names and files keep the original title.
export function titleParts() {
  return t('title').split(/([？！])/).filter(Boolean).map(text => {
    if (text==='？') return {text:'?',accent:true}
    if (text==='！') return {text:'!',accent:true}
    return {text,accent:false}
  })
}

export function resolveLanguage(preferences, override) {
  if (languages.includes(override)) return override
  for (const tag of preferences) {
    if (/^en(?:-|$)/i.test(tag)) return 'en'
    if (/^zh(?:-|$)/i.test(tag)) {
      return !/^zh-Hans\b/i.test(tag) && /-(Hant|TW|HK|MO)\b/i.test(tag) ? 'zh-TW' : 'zh-CN'
    }
  }
  return 'en'
}

export function setupLanguage() {
  const key = 'soft-serve.language'
  const menu = document.querySelector('#language')
  const trigger = menu.querySelector('summary')
  const options = [...menu.querySelectorAll('button')]
  const url = new URL(location.href)
  let saved
  try { saved = localStorage.getItem(key) } catch { /* Private browsing */ }
  const choice = url.searchParams.get('lang') ?? saved
  function apply(value) {
    const lang = resolveLanguage(navigator.languages?.length ? navigator.languages : [navigator.language], value)
    index = languages.indexOf(lang)
    document.documentElement.lang = lang
    document.title = t('title')
    document.querySelector('#wordmark').replaceChildren(...titleParts().map(({text,accent})=>{
      const part = document.createElement(accent ? 'i' : 'span')
      part.textContent = text
      return part
    }))
    document.querySelector('#language-name').textContent = options.find(item=>item.value===lang).textContent
    for (const item of options) item.setAttribute('aria-pressed',String(item.value===value))
    for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n)
    for (const node of document.querySelectorAll('[data-label]')) node.setAttribute('aria-label',t(node.dataset.label))
    document.querySelector('#recenter').title = t('recenter')
    document.querySelector('#postcard img').alt = t('alt')
  }
  function close() {
    menu.open = false
    trigger.focus({preventScroll:true})
  }
  for (const item of options) item.onclick = () => {
    apply(item.value)
    close()
    try {
      if (item.value==='auto') localStorage.removeItem(key)
      else localStorage.setItem(key,item.value)
    } catch { /* The selection still applies until reload. */ }
    url.searchParams.delete('lang')
    if (url.href!==location.href) history.replaceState(history.state,'',url)
  }
  menu.onkeydown = event => {
    if (event.key==='Escape' && menu.open) close()
  }
  document.addEventListener('pointerdown',event=>{
    if (menu.open && !menu.contains(event.target)) menu.open = false
  })
  document.addEventListener('focusin',event=>{
    if (menu.open && !menu.contains(event.target)) menu.open = false
  })
  apply(languages.includes(choice) ? choice : 'auto')
}
