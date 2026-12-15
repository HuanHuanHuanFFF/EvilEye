import { useEffect, useRef, useState } from 'react'
import { Activity, ChevronRight, CirclePause, History, RefreshCw } from 'lucide-react'
import { GameTable, toManual } from './live.ts'
import type { Batch, FeedState } from './live.ts'
import type { Match } from './engine.ts'
import { Modal } from './dialogs.tsx'
import { native } from './scanner.tsx'
import { storageKey } from './storage.ts'

type Mode = 'live' | 'off' | 'review'
const preference = storageKey('log-mode')
function preferred(): Mode {
  if (!native) return 'off'
  try {
    if (localStorage.getItem(preference) === 'off') return 'off'
  } catch {}
  return 'live'
}

function initial(mode: Mode) {
  return {
    mode,
    status: 'waiting' as FeedState,
    view: undefined as ReturnType<GameTable['snapshot']>,
    stats: new GameTable().stats,
    phase: '等开局',
    note: '',
    time: '',
    group: 0,
    ended: false,
  }
}

export function useGameLog() {
  const [state, set] = useState(() => initial(preferred()))
  const current = useRef(state.mode)
  const source = useRef(new GameTable())
  function switchTo(mode: Mode) {
    source.current = new GameTable()
    current.current = mode
    set(initial(mode))
    if (mode !== 'review')
      try {
        localStorage.setItem(preference, mode)
      } catch {}
    native?.postMessage('feed:' + mode)
  }
  useEffect(() => {
    if (!native) return
    const receive = (e: MessageEvent<string>) => {
      if (typeof e.data !== 'string' || !e.data.startsWith('feed|') || current.current === 'off') return
      try {
        const batch = JSON.parse(e.data.slice(5)) as Batch
        if (
          (batch.status === 'review') !== (current.current === 'review') &&
          batch.status !== 'error' &&
          batch.status !== 'missing'
        )
          return
        if (batch.reset || batch.status === 'starting') source.current = new GameTable()
        const game = source.current
        for (const event of batch.events) game.apply(event)
        set({
          mode: current.current,
          status: batch.status,
          view: game.snapshot(),
          phase: game.phase,
          note: game.warning,
          time: game.time,
          stats: { ...game.stats },
          group: game.group,
          ended: game.ended,
        })
      } catch {
        set((s) => ({ ...s, status: 'error', note: '日志解析失败，请重新同步' }))
      }
    }
    native.addEventListener('message', receive)
    native.postMessage('feed:' + current.current)
    return () => native?.removeEventListener('message', receive)
  }, [])
  const problem =
    state.note ||
    ({ error: '无法读取游戏日志', missing: '找不到最近的游戏日志' } as Record<string, string>)[
      state.status
    ]
  const review = state.mode === 'review'
  const label =
    state.mode === 'off'
      ? '手动'
      : problem
        ? state.phase === '部分同步' && state.status === 'live'
          ? '部分同步'
          : '需核对'
        : review
          ? '回放'
          : state.status === 'waiting'
            ? state.view
              ? '已离线'
              : '等游戏'
            : state.status === 'starting'
              ? '等日志'
              : state.phase
  const tracked = !!state.view
  useEffect(() => {
    native?.postMessage(tracked ? 'tracking:on' : 'tracking:off')
  }, [tracked])
  return { ...state, switchTo, label, problem, review, tracked }
}
export type Feed = ReturnType<typeof useGameLog>

function FlushSetting() {
  const [status, setStatus] = useState('pending')
  useEffect(() => {
    function receive(e: MessageEvent<string>) {
      if (typeof e.data === 'string' && e.data.startsWith('flush|')) setStatus(e.data.slice(6))
    }
    native?.addEventListener('message', receive)
    native?.postMessage('flush:get')
    return () => native?.removeEventListener('message', receive)
  }, [])
  const enabled = status === 'on'
  const message: Record<string, string> = {
    on: '已配置逐行写入。更改在下次启动游戏时生效。',
    off: '开启会在游戏目录新建 override.cfg。重启游戏生效，可能增加写盘。',
    missing: '未定位到 Steam 游戏目录，无法设置逐行写入。',
    custom: '已保留现有的 override.cfg，未更改日志设置。',
    error: '无法访问游戏配置，请检查目录权限。',
    pending: '正在检查游戏配置…',
  }
  return (
    <div className="flush-setting">
      <div>
        <b>游戏日志</b>
        <p>{message[status]}</p>
      </div>
      {(enabled || status === 'off' || status === 'error') && (
        <button
          className="soft"
          onClick={() => {
            setStatus('pending')
            native?.postMessage('flush:' + (status === 'error' ? 'get' : enabled ? 'off' : 'on'))
          }}
        >
          {status === 'error' ? '重试' : enabled ? '关闭逐行写入' : '开启逐行写入'}
        </button>
      )}
    </div>
  )
}

export function SyncButton({ feed, open }: { feed: Feed; open: () => void }) {
  if (!native) return null
  return (
    <button
      aria-label="自动记弹"
      className={
        'sync-button ' +
        (feed.problem ? 'bad' : feed.review ? 'review' : feed.mode === 'off' ? 'off' : '')
      }
      onClick={open}
      title={'自动记弹 · ' + feed.label + ' · 点击查看日志同步状态'}
    >
      <i />
      {feed.label}
    </button>
  )
}
export function FeedPanel({
  feed,
  close,
  take,
}: {
  feed: Feed
  close: () => void
  take: (m: Match) => void
}) {
  const { stats, mode, status, view } = feed
  const info =
    feed.problem ||
    (mode === 'off'
      ? '当前采用手动记录。启用后会从本次游戏日志重建对局。'
      : feed.review
        ? view
          ? '正在查看最近日志中的最后一局，回放不会修改手动记录。'
          : '最近日志中还没有可回放的对局。'
        : status === 'waiting'
          ? view
            ? '游戏已退出，暂留最后记录。'
            : '自动记弹已开启，启动游戏并进入多人对局后会自动接管。'
          : status === 'starting'
            ? '已检测到游戏，等待本次启动生成的日志。'
            : view
              ? '使用本局公开记录和你自己的道具提示，其他玩家的私有结果不参与计算。'
              : '已连接游戏，等待多人开局。')
  function select(m: Mode) {
    feed.switchTo(m)
    close()
  }
  return (
    <Modal title="自动记弹" close={close}>
      <div className="feed-status">
        <Activity />
        <b>{feed.label}</b>
        <span>{feed.time && '最近事件 ' + feed.time}</span>
      </div>
      <p className="hint">{info}</p>
      <div className="feed-stats">
        {[
          ['装填', stats.loads],
          ['出弹', stats.shots],
          ['使用道具', stats.uses],
          ['血量更新', stats.health],
        ].map(([label, n]) => (
          <div key={label}>
            <b>{n}</b>
            {label}
          </div>
        ))}
      </div>
      <p className="hint">统计来自本机 godot.log。游戏缓冲日志时，装填和道具提示会延迟。</p>
      <FlushSetting />
      <div className="feed-options">
        <button className="primary full" onClick={() => select('live')}>
          <RefreshCw />
          {mode === 'live' ? '重新同步当前游戏' : '开启实时同步'}
        </button>
        {mode !== 'off' && (
          <button className="plain" onClick={() => select('off')}>
            <CirclePause />
            切回手动记录
          </button>
        )}
        {!feed.review && (
          <button className="plain" onClick={() => select('review')}>
            <History />
            回放最近日志
          </button>
        )}
        {view && feed.phase !== '装填中' && view.round.players.length > 1 && (
          <button
            className="plain full"
            onClick={() => {
              take(toManual(view))
              select('off')
            }}
          >
            用当前局面替换手动记录并接管
            <ChevronRight />
          </button>
        )}
      </div>
    </Modal>
  )
}
