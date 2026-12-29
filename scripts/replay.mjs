import { readFileSync } from 'node:fs'
import { replay } from './motion-replay.mjs'

try {
  const [, ,path,...options] = process.argv
  if (!path) throw Error('用法 npm run replay -- 轨迹.txt [--csv] [--follow | --axis | --size | --light | --smooth | --natural | --steady | --phase | --free | --classic]')
  const algorithm = options.find(o=>['--follow','--axis','--size','--light','--smooth','--natural','--steady','--phase','--free','--classic'].includes(o))?.slice(2)
  const {frames,events,...stats} = replay(readFileSync(path,'utf8'),algorithm)
  if (stats.skipped) console.error('记录已超限，仅回放保留的开头部分')
  if (options.includes('--csv')) {
    const keys = ['ms','held','manual','targetX','targetZ','shownX','shownZ','replayX','replayZ','error','height']
    console.log(keys.join(','))
    for (const frame of frames) console.log(keys.map(k=>frame[k]).join(','))
  } else {
    console.log(JSON.stringify({...stats,events:events.map(e=>[e.ms,e.event])},null,2))
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
