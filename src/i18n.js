const languages = ['zh-CN','zh-TW','en']
const strings = {
  title: ['冰？冰冰冰！','冰？冰冰冰！','Ice? Ice Ice Ice!'],
  language: ['语言','語言','Language'],
  auto: ['跟随系统','跟隨系統','System default'],
  cone: ['三维甜筒','立體甜筒','3D ice cream cone'],
  guide: ['把手机当作手中的甜筒\n轻轻画圈，接住冰淇淋','把手機當作手中的甜筒\n輕輕畫圈，接住冰淇淋','Hold your phone like a cone.\nCircle gently to fill it.'],
  start: ['开始制作','開始製作','Start'],
  wait: ['等待授权…','等待授權…','Please wait…'],
  steady: ['握稳手机，正在校准','握穩手機，正在校準','Hold still while we calibrate.'],
  upright: ['请竖起手机再握稳','請直立握穩手機','Hold your phone upright and still.'],
  initial: ['正在校准，请竖直握稳手机约一秒','正在校準，請直立握穩手機約一秒','Hold your phone upright for a second to calibrate.'],
  aim: ['按住出料，在身前轻轻移动手机','按住擠出，在身前輕輕移動手機','Hold the button and gently move your phone.'],
  manual: ['模拟模式 · 按住出料键并拖动画圈','模擬模式 · 按住擠出鍵並拖動畫圈','Touch mode · Hold the button and drag in circles.'],
  reset: ['校准','校準','Reset'],
  recenter: ['重新校准视角','重新校準視角','Recalibrate view'],
  hold: ['按住出料','按住擠出','Hold to pour'],
  release: ['松开停止','放開停止','Lift to stop'],
  full: ['已达上限','已達上限','Full'],
  limit: ['已达上限，可完成制作或等掉落后再试','已達上限，可完成製作或等掉落後再試','Full. Finish now or wait for some to fall off.'],
  finish: ['完成','完成','Done'],
  restart: ['重新制作','重新製作','Start over'],
  inspect: ['单指拖动旋转，双指缩放','單指拖曳旋轉，雙指縮放','Drag to rotate, pinch to zoom'],
  share: ['保存与分享','儲存與分享','Save & share'],
  artwork: ['我的作品','我的作品','My creation'],
  close: ['关闭预览','關閉預覽','Close preview'],
  alt: ['成品图和游戏二维码','成品圖和遊戲 QR Code','My cone and a QR code to play'],
  scan: ['扫码，也来做一支','掃碼，也來做一支','Scan to make your own'],
  photo: ['正在生成图片…','正在產生圖片…','Making your image…'],
  photoError: ['图片生成失败，请关闭后重试','圖片產生失敗，請關閉後重試','Couldn’t make your image. Close and retry.'],
  saveHint: ['下载到文件，或长按图片选择「存储图像」','下載到檔案，或長按圖片選擇「儲存影像」','Download to files, or press and hold the image to save it.'],
  shareError: ['无法打开分享面板，可以试试下载','無法開啟分享選單，可以試試下載','Sharing unavailable. Try downloading instead.'],
  sharePhoto: ['分享图片','分享圖片','Share'],
  downloadPhoto: ['下载图片','下載圖片','Download'],
  makeMovie: ['制作 10 秒影片','製作 10 秒影片','Make a 10s video'],
  format: ['作品格式','作品格式','Format'],
  imageTab: ['图片','圖片','Image'],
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
    document.title = document.querySelector('h1').textContent = t('title')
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
