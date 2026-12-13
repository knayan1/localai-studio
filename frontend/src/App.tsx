import { useEffect, useState } from 'react'
import { useChat } from './hooks/useChat'
import { Sidebar } from './components/Sidebar'
import { Header } from './components/Header'
import { MessageList } from './components/MessageList'
import { Composer } from './components/Composer'

export default function App() {
  const chat = useChat()
  const [dark, setDark] = useState(true)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
  }, [dark])

  return (
    <div
      className="flex h-screen bg-white text-neutral-900 dark:bg-neutral-900 dark:text-neutral-100"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        chat.addFiles(e.dataTransfer.files)
      }}
    >
      {sidebarOpen && (
        <Sidebar
          convs={chat.convs}
          active={chat.active}
          streaming={chat.streaming}
          query={chat.q}
          onSearch={chat.setQ}
          onOpen={chat.openConv}
          onNew={chat.newChat}
          onRename={chat.rename}
          onDelete={chat.del}
          onCollapse={() => setSidebarOpen(false)}
          dark={dark}
          onToggleTheme={() => setDark(!dark)}
          apiVersion={chat.apiVersion}
        />
      )}
      <main className="flex-1 flex flex-col min-w-0">
        <Header
          sidebarOpen={sidebarOpen}
          onExpand={() => setSidebarOpen(true)}
          model={chat.model}
          models={chat.models}
          onModel={chat.setModel}
          busy={chat.busy}
          canThink={chat.canThink}
          think={chat.think}
          onToggleThink={chat.toggleThink}
        />
        <MessageList msgs={chat.msgs} busy={chat.busy} />
        <Composer
          empty={!chat.msgs.length}
          err={chat.err}
          onClearErr={chat.clearErr}
          atts={chat.atts}
          onRemoveAtt={chat.removeAtt}
          input={chat.input}
          onInput={chat.setInput}
          onSend={chat.send}
          onStop={chat.stop}
          busy={chat.busy}
          canImg={chat.canImg}
          onFiles={chat.addFiles}
        />
      </main>
    </div>
  )
}
