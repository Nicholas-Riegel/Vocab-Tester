import { useEffect, useRef, useState } from 'react'
import EditModal from './EditModal'

interface VocabWord {
	id: number
	word: string
	article: string | null
	english: string
	word_type: string
	source: string
	chapter: number
	forms: string | null
	plural: string | null
	notes: string | null
	example: string | null
	flagged: number
	noun_flagged: number
	level: string | null
	realm_ids: string | null  // Comma-separated realm IDs, e.g. '1,3,5'
}

const SOURCES = [
	{ label: 'All', value: '' },
	{ label: 'A1', value: 'Deutsch Intensiv A1' },
	{ label: 'A2', value: 'Deutsch Intensiv A2' },
	{ label: 'B1', value: 'Deutsch Intensiv B1' },
	{ label: 'B2', value: 'Deutsch Intensiv B2' },
	{ label: 'C1', value: 'C1' },
	{ label: 'Frequency List', value: 'Frequency List' },
	{ label: 'Reading', value: 'Reading' },
	{ label: 'Aspekt Wortschatz mit Präposition', value: 'Aspekt Wortschatz mit Präposition' },
]

const WORD_TYPES = [
	{ label: 'All', value: '' },
	{ label: 'Noun', value: 'noun' },
	{ label: 'Verb', value: 'verb' },
	{ label: 'Phrase', value: 'phrase' },
	{ label: 'Other', value: 'other' },
]

const STATUSES = [
	{ label: 'Flagged', value: 'flagged' },
	{ label: 'Super-flagged', value: 'superflagged' },
	{ label: 'Essential', value: 'essential' },
	{ label: 'All', value: 'all' },
]

interface Realm {
	id: number
	name: string
}

function VocabTable() {
	
	const [words, setWords] = useState<VocabWord[]>([])
    const [source, setSource] = useState('')
    const [chapter, setChapter] = useState('')
    const [sourceChapters, setSourceChapters] = useState<Record<string, number[]>>({})
    const [wordType, setWordType] = useState('')
    const [status, setStatus] = useState('all')
    const [realm, setRealm] = useState('')
    const [realms, setRealms] = useState<Realm[]>([])
    const [selectedIndex, setSelectedIndex] = useState(0)
    const [answerVisible, setAnswerVisible] = useState(false)
    const [examplesVisible, setExamplesVisible] = useState(true)
    const [realmVisible, setRealmVisible] = useState(false)
    const [editingWord, setEditingWord] = useState<VocabWord | null>(null)
    const [showLegend, setShowLegend] = useState(false)
    
    const rowRefs = useRef<(HTMLTableRowElement | null)[]>([])
    const selectedIndexRef = useRef(0)
    const wordsRef = useRef<VocabWord[]>([])
    const statusRef = useRef('all')
    const wordTypeRef = useRef('')
    const realmRef = useRef('')
    const editingWordRef = useRef<VocabWord | null>(null)

    const moveTo = (newIndex: number) => {
        selectedIndexRef.current = newIndex
        setSelectedIndex(newIndex)
        rowRefs.current[newIndex]?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    }

    const fetchWords = () => {

        const params = new URLSearchParams()
        if (source) params.append('source', source)
        if (source && chapter) params.append('chapter', chapter)
        if (wordType) params.append('word_type', wordType)
        if (realm) params.append('realm', realm)
        params.append('status', status)

        fetch(`http://127.0.0.1:8000/vocab?${params}`)
        .then(res => res.json())
        .then(data => {
            console.log('Fetched words:', data.map((w: VocabWord) => ({ id: w.id, word: w.word, example: w.example })))
            setWords(data)
            wordsRef.current = data
            moveTo(0)
        })
    }

    useEffect(() => {
        // Fetch realms on component mount
        fetch('http://127.0.0.1:8000/realms')
            .then(res => res.json())
            .then(data => setRealms(data))
        fetch('http://127.0.0.1:8000/sources')
            .then(res => res.json())
            .then((data: { source: string, chapters: number[] }[]) =>
                setSourceChapters(Object.fromEntries(data.map(d => [d.source, d.chapters]))))
    }, [])

    useEffect(() => {
        fetchWords()
    }, [source, chapter, wordType, status, realm])

    useEffect(() => {

        let repeatInterval: number | null = null
        let repeatTimeout: number | null = null

        const handleKey = (key: string) => {
            if (editingWordRef.current) return
            const len = wordsRef.current.length
            if (key === 'ArrowDown') {
                moveTo(Math.min(selectedIndexRef.current + 1, len - 1))
            } else if (key === 'ArrowUp') {
                moveTo(Math.max(selectedIndexRef.current - 1, 0))
            } else if (key === 'ArrowRight') {
                setAnswerVisible(true)
            } else if (key === 'ArrowLeft') {
                setAnswerVisible(false)
            } else if (key === 'e' || key === 'E') {
                setExamplesVisible(prev => !prev)
            } else if (key === 'r' || key === 'R') {
                setRealmVisible(prev => !prev)
            } else if (key === '1' || key === '2' || key === '3' || key === '4') {
                const word = wordsRef.current[selectedIndexRef.current]
                if (!word) return
                // Map keyboard 1/2/3 to database 0/1/2
                const newFlag = parseInt(key) - 1
                
                // In noun mode, update noun_flagged instead of flagged
                if (wordTypeRef.current === 'noun') {
                    setWords(prev => {
                        const updated = prev.map(w => w.id === word.id ? { ...w, noun_flagged: newFlag } : w)
                        wordsRef.current = updated
                        return updated
                    })
                    fetch(`http://127.0.0.1:8000/vocab/${word.id}/noun_flag`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ noun_flagged: newFlag }),
                    })
                } else {
                    setWords(prev => {
                        const updated = prev.map(w => w.id === word.id ? { ...w, flagged: newFlag } : w)
                        wordsRef.current = updated
                        return updated
                    })
                    fetch(`http://127.0.0.1:8000/vocab/${word.id}/flag`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ flagged: newFlag }),
                    })
                }
            } else if (key === 'Enter') {
                const word = wordsRef.current[selectedIndexRef.current]
                if (word) { editingWordRef.current = word; setEditingWord(word) }
            }
        }

        const handleKeyDown = (e: KeyboardEvent) => {
            // Don't intercept keys when modal is open
            if (editingWordRef.current) return
            
            if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
                e.preventDefault()
            }
            if (e.key === 'Enter') {
                e.preventDefault()
            }
            if (e.repeat) return
            if (e.metaKey && e.key === 'ArrowDown') {
                e.preventDefault()
                moveTo(Math.min(selectedIndexRef.current + 29, wordsRef.current.length - 1))
                return
            }
            if (e.metaKey && e.key === 'ArrowUp') {
                e.preventDefault()
                moveTo(Math.max(selectedIndexRef.current - 29, 0))
                return
            }
            if (e.key === 'PageDown') {
                e.preventDefault()
                moveTo(wordsRef.current.length - 1)
                return
            }
            if (e.key === 'PageUp') {
                e.preventDefault()
                moveTo(0)
                return
            }
            handleKey(e.key)
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                repeatTimeout = window.setTimeout(() => {
                    repeatInterval = window.setInterval(() => handleKey(e.key), 50)
                }, 300)
            }
        }

        const handleKeyUp = () => {
            // Don't handle key repeats when modal is open
            if (editingWordRef.current) return
            
            if (repeatTimeout) clearTimeout(repeatTimeout)
            if (repeatInterval) clearInterval(repeatInterval)
        }

        window.addEventListener('keydown', handleKeyDown)
        window.addEventListener('keyup', handleKeyUp)
        return () => {
            window.removeEventListener('keydown', handleKeyDown)
            window.removeEventListener('keyup', handleKeyUp)
            if (repeatTimeout) clearTimeout(repeatTimeout)
            if (repeatInterval) clearInterval(repeatInterval)
        }
    }, [])

	const rowClass = (w: VocabWord, i: number) => {
		const classes = []
		if (i === selectedIndex) classes.push('row-selected')

        if (w.flagged === 3) classes.push('row-essential')
        else if (w.flagged === 2) classes.push('row-super-flagged')
        else if (w.flagged === 1) classes.push('row-flagged')
        if (w.noun_flagged === 3) classes.push('row-noun-essential')
        else if (w.noun_flagged === 2) classes.push('row-noun-super-flagged')
        else if (w.noun_flagged === 1) classes.push('row-noun-flagged')

        return classes.join(' ')
	}

	// Helper to display realms for a word (convert IDs to display names)
	const displayRealms = (word: VocabWord): string => {
		if (!word.realm_ids) return ''
		try {
			const realmIds = word.realm_ids.split(',').map(id => id.trim()).filter(id => id)
			const display = realmIds
				.map(idStr => {
					const id = Number(idStr)
					const realm = realms.find(r => r.id === id)
					return realm ? realm.name : idStr
				})
				.join(', ')
			return display
		} catch {
			return ''
		}
	}

	const handleSave = (updated: VocabWord) => {
		fetch(`http://127.0.0.1:8000/vocab/${updated.id}`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(updated),
		})
		.then(res => res.json())
		.then(saved => {
			setWords(prev => {
				const next = prev.map(w => w.id === saved.id ? saved : w)
				wordsRef.current = next
				return next
			})
			editingWordRef.current = null
			setEditingWord(null)
		})
	}

	const handleDelete = () => {
		if (!editingWordRef.current) return
		const word = editingWordRef.current
		if (!window.confirm(`Delete "${word.word}"? This cannot be undone.`)) return
		fetch(`http://127.0.0.1:8000/vocab/${word.id}`, { method: 'DELETE' })
			.then(() => {
				setWords(prev => {
					const next = prev.filter(w => w.id !== word.id)
					wordsRef.current = next
					return next
				})
				setSelectedIndex(prev => Math.min(prev, wordsRef.current.length - 1))
				editingWordRef.current = null
				setEditingWord(null)
			})
	}

	return (
		<div>
            <div className="toolbar">
                <div className="filters">
                    <label>
                    Section:
                    <select value={source} onChange={e => { setSource(e.target.value); setChapter('') }}>
                        {SOURCES.map(s => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                        {Object.keys(sourceChapters)
                            .filter(s => !SOURCES.some(o => o.value === s) && s !== 'Browser Extension' && s.toLowerCase() !== 'reading')
                            .map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                    </label>
                    {(sourceChapters[source]?.length ?? 0) > 0 && (
                    <label>
                    Chapter:
                    <select value={chapter} onChange={e => setChapter(e.target.value)}>
                        <option value="">All</option>
                        {sourceChapters[source].map(c => (
                        <option key={c} value={c}>{c}</option>
                        ))}
                    </select>
                    </label>
                    )}
                    <label>
                    Word type:
                    <select value={wordType} onChange={e => { wordTypeRef.current = e.target.value; setWordType(e.target.value) }}>
                        {WORD_TYPES.map(t => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                        ))}
                    </select>
                    </label>
                    <label>
                    Realm:
                    <select value={realm} onChange={e => { realmRef.current = e.target.value; setRealm(e.target.value) }}>
                        <option value="">All</option>
                        {realms.map(r => (
                        <option key={r.name} value={r.name}>{r.name}</option>
                        ))}
                    </select>
                    </label>
                    <label>
                    Status:
                    <select value={status} onChange={e => { statusRef.current = e.target.value; setStatus(e.target.value) }}>
                        {STATUSES.map(s => (
                        <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                    </select>
                    </label>
                </div>
                <button className="help-button" onClick={() => setShowLegend(!showLegend)}>?
                </button>
            </div>
            {showLegend && (
                <div className="legend">
                    <span><kbd>↑</kbd><kbd>↓</kbd> navigate</span>
                    <span><kbd>→</kbd><kbd>←</kbd> show / hide answer</span>
                    <span><kbd>E</kbd> toggle examples</span>
                    <span><kbd>R</kbd> toggle realms</span>
                    <span><kbd>1</kbd> unflag <kbd>2</kbd> flag <kbd>3</kbd> super-flag <kbd>4</kbd> essential</span>
                    <span><kbd>↵</kbd> edit</span>
                </div>
            )}

            <div className={`table-wrapper${answerVisible ? ' answer-visible' : ''}${wordType === 'noun' ? ' noun-mode' : ''}${!examplesVisible ? ' examples-hidden' : ''}${!realmVisible ? ' realm-hidden' : ''}`}>
                <table className="header-table">
                    <thead>
                        <tr>
                            <th className="row-num">#</th>
                            <th className="article-col">Art.</th>
                            <th>Word</th>
                            <th className="answer-col forms-col">Verb Forms</th>
                            <th className="answer-col">Plural</th>
                            <th className="answer-col">Notes</th>
                            <th className="question-col">Example</th>
                            <th className="answer-col">English</th>
                            <th className="realms-col">Realms</th>
                        </tr>
                    </thead>
                </table>
                <div className="table-container">
                    <table>
                        <tbody>
                            {words.map((w, i) => (
                            <tr key={w.id} ref={el => { rowRefs.current[i] = el }} className={rowClass(w, i)} onClick={() => moveTo(i)}>
                                <td className="row-num">{i + 1}</td>
                                <td className="article-col">{wordType === 'noun' ? (i === selectedIndex ? (w.article ?? '') : '') : (w.article ?? '')}</td>
                                <td>{w.word}</td>
                                <td className="answer-col forms-col">{i === selectedIndex ? (w.forms ?? '') : ''}</td>
                                <td className="answer-col">{i === selectedIndex ? (w.plural ?? '') : ''}</td>
                                <td className="answer-col">{i === selectedIndex ? (w.notes ?? '') : ''}</td>
                                <td className="question-col">{wordType === 'noun' ? (i === selectedIndex ? (w.example ?? '') : '') : (w.example ?? '')}</td>
                                <td className="answer-col">{i === selectedIndex ? w.english : ''}</td>
                                <td className="realms-col">{displayRealms(w)}</td>
                            </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
			{editingWord && (
				<EditModal
					word={editingWord}
					realms={realms}
					onSave={handleSave}
					onDelete={handleDelete}
					onClose={() => { editingWordRef.current = null; setEditingWord(null) }}
				/>
			)}
		</div>
	)
}

export default VocabTable