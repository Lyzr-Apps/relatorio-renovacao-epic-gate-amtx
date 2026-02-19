'use client'

import React, { useState, useCallback, useRef, useEffect } from 'react'
import { callAIAgent, type AIAgentResponse } from '@/lib/aiAgent'
import { uploadAndTrainDocument } from '@/lib/ragKnowledgeBase'
import { useLyzrAgentEvents } from '@/lib/lyzrAgentEvents'
import { AgentActivityPanel } from '@/components/AgentActivityPanel'
import { Button } from '@/components/ui/button'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Progress } from '@/components/ui/progress'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { FiUpload, FiFileText, FiShield, FiAlertTriangle, FiCheck, FiChevronDown, FiChevronUp, FiDownload, FiEdit3, FiClock, FiSearch, FiPlus, FiTrash2, FiX, FiArrowLeft, FiRefreshCw, FiBarChart2, FiHome, FiList, FiMenu, FiChevronRight } from 'react-icons/fi'

// ─── Constants ───────────────────────────────────────────────────────────────

const MANAGER_AGENT_ID = '69973ad56193c0774e0bbbf4'
const REPORT_AGENT_ID = '69973ad5af750e230a902900'
const RAG_ID = '69973a86e12ce168202d702c'
const LS_KEY = 'renovacao_analises'

// ─── Types ───────────────────────────────────────────────────────────────────

type Screen = 'dashboard' | 'nova-analise' | 'revisao' | 'historico'

interface Cobertura {
  nome: string
  valor_cobertura: string
  premio: string
  franquia: string
}

interface Sinistro {
  data: string
  tipo: string
  descricao: string
  valor: string
  status: string
}

interface CoberturaProposta {
  nome: string
  valor_atual: string
  valor_proposto: string
  justificativa: string
}

interface Proposta {
  titulo: string
  descricao: string
  coberturas_propostas: CoberturaProposta[]
  justificativa_tecnica: string
}

interface Recomendacao {
  titulo: string
  descricao: string
  prioridade: string
}

interface CoordenadorResponse {
  situacao_atual: {
    resumo: string
    dados_cadastrais: {
      nome_segurado: string
      cpf_cnpj: string
      endereco: string
      contato: string
      corretor: string
    }
    vigencia: {
      data_inicio: string
      data_termino: string
      numero_apolice: string
      seguradora: string
    }
    coberturas: Cobertura[]
  }
  sinistralidade: {
    resumo: string
    sinistros: Sinistro[]
    taxa_sinistralidade: string
    impacto: string
  }
  proposta_1: Proposta
  proposta_2: Proposta
  recomendacoes: Recomendacao[]
}

interface SavedAnalysis {
  id: string
  clientName: string
  seguradora: string
  dataAnalise: string
  dataVencimento: string
  status: 'pendente' | 'analisado' | 'relatorio_gerado'
  data: CoordenadorResponse | null
  pdfUrl?: string
}

interface UploadedFileInfo {
  name: string
  size: number
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9)
}

function parseAgentResult(result: AIAgentResponse): CoordenadorResponse | null {
  try {
    const responseResult = result?.response?.result
    if (!responseResult) return null
    if (typeof responseResult === 'string') {
      try {
        return JSON.parse(responseResult)
      } catch {
        return null
      }
    }
    return responseResult as unknown as CoordenadorResponse
  } catch {
    return null
  }
}

function loadAnalyses(): SavedAnalysis[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function saveAnalyses(analyses: SavedAnalysis[]) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(analyses))
  } catch {
    // silently fail
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function statusLabel(s: string): string {
  if (s === 'pendente') return 'Pendente'
  if (s === 'analisado') return 'Analisado'
  if (s === 'relatorio_gerado') return 'Relatorio Gerado'
  return s
}

function statusColor(s: string): string {
  if (s === 'pendente') return 'bg-yellow-100 text-yellow-800 border-yellow-300'
  if (s === 'analisado') return 'bg-blue-100 text-blue-800 border-blue-300'
  if (s === 'relatorio_gerado') return 'bg-green-100 text-green-800 border-green-300'
  return 'bg-gray-100 text-gray-800 border-gray-300'
}

function priorityColor(p: string): string {
  const lower = (p ?? '').toLowerCase()
  if (lower === 'alta' || lower === 'high') return 'bg-red-100 text-red-800 border-red-300'
  if (lower === 'media' || lower === 'medium') return 'bg-yellow-100 text-yellow-800 border-yellow-300'
  return 'bg-green-100 text-green-800 border-green-300'
}

// ─── Markdown renderer ──────────────────────────────────────────────────────

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// ─── Sample Data ─────────────────────────────────────────────────────────────

const SAMPLE_DATA: CoordenadorResponse = {
  situacao_atual: {
    resumo: 'Apolice de seguro empresarial com cobertura ampla para a empresa Industrias Silva Ltda. A apolice esta proxima do vencimento e necessita de revisao das coberturas atuais frente aos riscos identificados.',
    dados_cadastrais: {
      nome_segurado: 'Industrias Silva Ltda',
      cpf_cnpj: '12.345.678/0001-90',
      endereco: 'Rua das Industrias, 500 - Sao Paulo/SP',
      contato: '(11) 3456-7890 / contato@industriassilva.com.br',
      corretor: 'Ana Paula Mendes - SUSEP 15.000.123456'
    },
    vigencia: {
      data_inicio: '01/03/2025',
      data_termino: '01/03/2026',
      numero_apolice: 'APL-2025-001234',
      seguradora: 'Porto Seguro S.A.'
    },
    coberturas: [
      { nome: 'Incendio, Raio e Explosao', valor_cobertura: 'R$ 5.000.000,00', premio: 'R$ 12.500,00', franquia: 'R$ 25.000,00' },
      { nome: 'Danos Eletricos', valor_cobertura: 'R$ 500.000,00', premio: 'R$ 3.200,00', franquia: 'R$ 5.000,00' },
      { nome: 'Responsabilidade Civil', valor_cobertura: 'R$ 1.000.000,00', premio: 'R$ 4.800,00', franquia: 'R$ 10.000,00' },
      { nome: 'Lucros Cessantes', valor_cobertura: 'R$ 2.000.000,00', premio: 'R$ 8.600,00', franquia: 'R$ 50.000,00' }
    ]
  },
  sinistralidade: {
    resumo: 'Historico de sinistralidade moderado nos ultimos 3 anos, com 2 ocorrencias registradas.',
    sinistros: [
      { data: '15/07/2024', tipo: 'Danos Eletricos', descricao: 'Curto-circuito no painel eletrico principal causando danos a equipamentos', valor: 'R$ 85.000,00', status: 'Regulado' },
      { data: '03/11/2023', tipo: 'Incendio', descricao: 'Principio de incendio no almoxarifado - contido pelo sistema de sprinklers', valor: 'R$ 42.000,00', status: 'Pago' }
    ],
    taxa_sinistralidade: '43,7%',
    impacto: 'A taxa de sinistralidade esta dentro dos parametros aceitaveis, porem os dois sinistros de danos eletricos indicam necessidade de revisao da cobertura e aumento do limite.'
  },
  proposta_1: {
    titulo: 'Proposta Conservadora - Ajuste de Limites',
    descricao: 'Mantem a estrutura atual com ajustes nos limites de cobertura baseados na sinistralidade observada.',
    coberturas_propostas: [
      { nome: 'Incendio, Raio e Explosao', valor_atual: 'R$ 5.000.000,00', valor_proposto: 'R$ 5.500.000,00', justificativa: 'Correcao monetaria e adequacao ao valor atualizado do patrimonio' },
      { nome: 'Danos Eletricos', valor_atual: 'R$ 500.000,00', valor_proposto: 'R$ 750.000,00', justificativa: 'Aumento de 50% devido ao historico de sinistros nesta cobertura' },
      { nome: 'Responsabilidade Civil', valor_atual: 'R$ 1.000.000,00', valor_proposto: 'R$ 1.200.000,00', justificativa: 'Adequacao ao porte atual da operacao' }
    ],
    justificativa_tecnica: 'Esta proposta prioriza a seguranca do segurado com ajustes moderados nos limites, especialmente na cobertura de danos eletricos que apresentou sinistralidade recorrente.'
  },
  proposta_2: {
    titulo: 'Proposta Ampliada - Protecao Completa',
    descricao: 'Amplia significativamente as coberturas e inclui protecoes adicionais para riscos emergentes.',
    coberturas_propostas: [
      { nome: 'Incendio, Raio e Explosao', valor_atual: 'R$ 5.000.000,00', valor_proposto: 'R$ 7.000.000,00', justificativa: 'Cobertura total do patrimonio incluindo benfeitorias recentes' },
      { nome: 'Danos Eletricos', valor_atual: 'R$ 500.000,00', valor_proposto: 'R$ 1.000.000,00', justificativa: 'Dobro do limite atual considerando modernizacao do parque eletrico' },
      { nome: 'Cyber Riscos', valor_atual: 'Nao contratado', valor_proposto: 'R$ 500.000,00', justificativa: 'Nova cobertura essencial para operacoes digitais da empresa' }
    ],
    justificativa_tecnica: 'Proposta abrangente que inclui riscos ciberneticos, cada vez mais relevantes para industrias com automacao. O investimento adicional no premio e compensado pela protecao ampliada.'
  },
  recomendacoes: [
    { titulo: 'Revisao do Sistema Eletrico', descricao: 'Recomenda-se inspecao e manutencao preventiva do sistema eletrico da unidade para reduzir riscos de sinistros recorrentes.', prioridade: 'Alta' },
    { titulo: 'Implementar Programa de Prevencao', descricao: 'Desenvolver programa formal de prevencao de perdas com treinamentos periodicos para colaboradores.', prioridade: 'Media' },
    { titulo: 'Seguro Cyber Riscos', descricao: 'Avaliar contratacao de seguro especifico para riscos ciberneticos, considerando o crescimento da automacao industrial.', prioridade: 'Alta' },
    { titulo: 'Atualizacao Cadastral', descricao: 'Atualizar o valor do patrimonio segurado com base em laudo de avaliacao recente.', prioridade: 'Media' }
  ]
}

const SAMPLE_ANALYSES: SavedAnalysis[] = [
  {
    id: 'sample-1',
    clientName: 'Industrias Silva Ltda',
    seguradora: 'Porto Seguro S.A.',
    dataAnalise: '2026-02-15T10:30:00Z',
    dataVencimento: '01/03/2026',
    status: 'analisado',
    data: SAMPLE_DATA,
    pdfUrl: undefined
  },
  {
    id: 'sample-2',
    clientName: 'Comercio ABC S.A.',
    seguradora: 'Bradesco Seguros',
    dataAnalise: '2026-02-10T14:00:00Z',
    dataVencimento: '15/04/2026',
    status: 'relatorio_gerado',
    data: null,
    pdfUrl: 'https://example.com/sample.pdf'
  },
  {
    id: 'sample-3',
    clientName: 'Tech Solutions ME',
    seguradora: 'SulAmerica',
    dataAnalise: '2026-02-18T09:00:00Z',
    dataVencimento: '28/02/2026',
    status: 'pendente',
    data: null,
    pdfUrl: undefined
  }
]

// ─── Collapsible Section ─────────────────────────────────────────────────────

function CollapsibleSection({
  title,
  icon,
  children,
  defaultOpen = true
}: {
  title: string
  icon: React.ReactNode
  children: React.ReactNode
  defaultOpen?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <Card className="border border-border/30 shadow-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between p-5 text-left hover:bg-secondary/30 transition-colors rounded-t-lg"
      >
        <div className="flex items-center gap-3">
          {icon}
          <span className="font-serif font-semibold text-lg text-foreground">{title}</span>
        </div>
        {open ? <FiChevronUp className="w-5 h-5 text-muted-foreground" /> : <FiChevronDown className="w-5 h-5 text-muted-foreground" />}
      </button>
      {open && (
        <CardContent className="pt-0 pb-5 px-5">
          <Separator className="mb-4 bg-border/30" />
          {children}
        </CardContent>
      )}
    </Card>
  )
}

// ─── Inline Editable Field ───────────────────────────────────────────────────

function EditableField({
  value,
  onChange,
  multiline = false
}: {
  value: string
  onChange: (v: string) => void
  multiline?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)

  useEffect(() => {
    setDraft(value)
  }, [value])

  if (editing) {
    return (
      <div className="flex items-start gap-2 w-full">
        {multiline ? (
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="flex-1 text-sm"
            rows={3}
          />
        ) : (
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            className="flex-1 text-sm"
          />
        )}
        <Button
          size="sm"
          variant="default"
          onClick={() => { onChange(draft); setEditing(false) }}
          className="shrink-0"
        >
          <FiCheck className="w-4 h-4" />
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => { setDraft(value); setEditing(false) }}
          className="shrink-0"
        >
          <FiX className="w-4 h-4" />
        </Button>
      </div>
    )
  }
  return (
    <div className="flex items-start gap-2 group cursor-pointer" onClick={() => setEditing(true)}>
      <span className="text-sm flex-1">{value || '---'}</span>
      <FiEdit3 className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 mt-0.5" />
    </div>
  )
}

// ─── ErrorBoundary ───────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Algo deu errado</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Tentar novamente
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Agent Info Footer ───────────────────────────────────────────────────────

function AgentInfoFooter({ activeAgentId }: { activeAgentId: string | null }) {
  const agents = [
    { id: MANAGER_AGENT_ID, name: 'Coordenador de Renovacao', purpose: 'Analise e propostas de renovacao' },
    { id: REPORT_AGENT_ID, name: 'Gerador de Relatorio PDF', purpose: 'Geracao de relatorio profissional' }
  ]
  return (
    <Card className="border border-border/30 shadow-sm">
      <CardContent className="p-4">
        <div className="flex items-center gap-2 mb-3">
          <FiShield className="w-4 h-4 text-primary" />
          <span className="font-serif font-semibold text-sm">Agentes Ativos</span>
        </div>
        <div className="space-y-2">
          {agents.map(a => (
            <div key={a.id} className="flex items-center gap-2 text-xs">
              <div className={cn('w-2 h-2 rounded-full shrink-0', activeAgentId === a.id ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/40')} />
              <span className="font-medium">{a.name}</span>
              <span className="text-muted-foreground">- {a.purpose}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Page() {
  // ─── State ─────────────────────────────────────────────────────────────────
  const [currentScreen, setCurrentScreen] = useState<Screen>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sampleMode, setSampleMode] = useState(false)

  // Dashboard
  const [analyses, setAnalyses] = useState<SavedAnalysis[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')

  // Nova Analise
  const [uploadedFiles, setUploadedFiles] = useState<UploadedFileInfo[]>([])
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [clientName, setClientName] = useState('')
  const [observations, setObservations] = useState('')
  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeError, setAnalyzeError] = useState<string | null>(null)
  const [analyzeProgress, setAnalyzeProgress] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Revisao
  const [analysisData, setAnalysisData] = useState<CoordenadorResponse | null>(null)
  const [currentAnalysisId, setCurrentAnalysisId] = useState<string | null>(null)
  const [currentClientName, setCurrentClientName] = useState('')
  const [generating, setGenerating] = useState(false)
  const [generateError, setGenerateError] = useState<string | null>(null)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null)
  const [generateSuccess, setGenerateSuccess] = useState<string | null>(null)

  // Active agent tracking
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)

  // Session for agent events
  const [sessionId, setSessionId] = useState<string | null>(null)
  const agentActivity = useLyzrAgentEvents(sessionId)

  // ─── Load from localStorage ────────────────────────────────────────────────
  useEffect(() => {
    setAnalyses(loadAnalyses())
  }, [])

  // ─── Derived data ──────────────────────────────────────────────────────────
  const displayAnalyses = sampleMode ? SAMPLE_ANALYSES : analyses
  const filteredAnalyses = displayAnalyses.filter(a => {
    const matchesSearch = (a.clientName ?? '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (a.seguradora ?? '').toLowerCase().includes(searchTerm.toLowerCase())
    const matchesStatus = statusFilter === 'all' || a.status === statusFilter
    return matchesSearch && matchesStatus
  })

  // ─── Analysis progress simulation ─────────────────────────────────────────
  useEffect(() => {
    if (!analyzing) {
      setAnalyzeProgress(0)
      return
    }
    const interval = setInterval(() => {
      setAnalyzeProgress(prev => {
        if (prev >= 90) return prev
        return prev + Math.random() * 8
      })
    }, 800)
    return () => clearInterval(interval)
  }, [analyzing])

  // ─── Upload handler ────────────────────────────────────────────────────────
  const handleFileUpload = useCallback(async (files: FileList | File[]) => {
    const fileArr = Array.from(files)
    if (fileArr.length === 0) return
    setUploading(true)
    setUploadError(null)
    for (const file of fileArr) {
      try {
        const ragResult = await uploadAndTrainDocument(RAG_ID, file)
        if (ragResult.success) {
          setUploadedFiles(prev => [...prev, { name: file.name, size: file.size }])
        } else {
          setUploadError(ragResult.error ?? 'Falha ao enviar arquivo ' + file.name)
        }
      } catch {
        setUploadError('Erro de rede ao enviar ' + file.name)
      }
    }
    setUploading(false)
  }, [])

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
  }, [])

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer.files?.length > 0) {
      handleFileUpload(e.dataTransfer.files)
    }
  }, [handleFileUpload])

  // ─── Analyze handler ──────────────────────────────────────────────────────
  const handleAnalyze = useCallback(async () => {
    if (!clientName.trim()) {
      setAnalyzeError('Por favor, informe o nome do cliente.')
      return
    }
    if (uploadedFiles.length === 0) {
      setAnalyzeError('Por favor, envie ao menos um documento.')
      return
    }
    setAnalyzing(true)
    setAnalyzeError(null)
    setActiveAgentId(MANAGER_AGENT_ID)
    agentActivity.setProcessing(true)

    const message = `Analise os documentos da apolice de seguro carregados na base de conhecimento.
Cliente: ${clientName}
Observacoes: ${observations}
Documentos carregados: ${uploadedFiles.map(f => f.name).join(', ')}

Extraia todos os dados cadastrais, vigencia, coberturas, franquias, condicoes e restricoes.
Analise a sinistralidade e gere duas propostas de melhoria com justificativas tecnicas e recomendacoes personalizadas.`

    try {
      const result = await callAIAgent(message, MANAGER_AGENT_ID)
      if (result?.session_id) {
        setSessionId(result.session_id)
      }
      if (result.success) {
        const parsed = parseAgentResult(result)
        if (parsed) {
          setAnalysisData(parsed)
          const newId = generateId()
          setCurrentAnalysisId(newId)
          setCurrentClientName(clientName)
          const seg = parsed?.situacao_atual?.vigencia?.seguradora ?? 'N/A'
          const venc = parsed?.situacao_atual?.vigencia?.data_termino ?? 'N/A'
          const newAnalysis: SavedAnalysis = {
            id: newId,
            clientName,
            seguradora: seg,
            dataAnalise: new Date().toISOString(),
            dataVencimento: venc,
            status: 'analisado',
            data: parsed,
            pdfUrl: undefined
          }
          const updated = [...analyses, newAnalysis]
          setAnalyses(updated)
          saveAnalyses(updated)
          setAnalyzeProgress(100)
          setCurrentScreen('revisao')
          // Reset form
          setUploadedFiles([])
          setClientName('')
          setObservations('')
        } else {
          setAnalyzeError('Nao foi possivel interpretar a resposta do agente. Tente novamente.')
        }
      } else {
        setAnalyzeError(result?.error ?? 'Erro na analise. Tente novamente.')
      }
    } catch {
      setAnalyzeError('Erro de rede ao realizar a analise.')
    }
    setAnalyzing(false)
    setActiveAgentId(null)
    agentActivity.setProcessing(false)
  }, [clientName, observations, uploadedFiles, analyses, agentActivity])

  // ─── Generate Report handler ──────────────────────────────────────────────
  const handleGenerateReport = useCallback(async () => {
    if (!analysisData) return
    setGenerating(true)
    setGenerateError(null)
    setGenerateSuccess(null)
    setPdfUrl(null)
    setActiveAgentId(REPORT_AGENT_ID)
    agentActivity.setProcessing(true)

    const message = `Gere um relatorio profissional de renovacao de apolice em PDF com os seguintes dados:
${JSON.stringify(analysisData, null, 2)}`

    try {
      const result = await callAIAgent(message, REPORT_AGENT_ID)
      if (result?.session_id) {
        setSessionId(result.session_id)
      }
      if (result.success) {
        const files = result.module_outputs?.artifact_files
        if (Array.isArray(files) && files.length > 0) {
          const url = files[0]?.file_url
          if (url) {
            setPdfUrl(url)
            setGenerateSuccess('Relatorio PDF gerado com sucesso!')
            // Update analysis status
            if (currentAnalysisId) {
              const updated = analyses.map(a =>
                a.id === currentAnalysisId ? { ...a, status: 'relatorio_gerado' as const, pdfUrl: url } : a
              )
              setAnalyses(updated)
              saveAnalyses(updated)
            }
          }
        } else {
          setGenerateSuccess('Relatorio gerado. O agente confirmou a geracao.')
        }
      } else {
        setGenerateError(result?.error ?? 'Erro ao gerar relatorio.')
      }
    } catch {
      setGenerateError('Erro de rede ao gerar relatorio.')
    }
    setGenerating(false)
    setActiveAgentId(null)
    agentActivity.setProcessing(false)
  }, [analysisData, currentAnalysisId, analyses, agentActivity])

  // ─── View analysis from history ───────────────────────────────────────────
  const handleViewAnalysis = useCallback((analysis: SavedAnalysis) => {
    if (analysis.data) {
      setAnalysisData(analysis.data)
      setCurrentAnalysisId(analysis.id)
      setCurrentClientName(analysis.clientName)
      setPdfUrl(analysis.pdfUrl ?? null)
      setGenerateError(null)
      setGenerateSuccess(null)
      setCurrentScreen('revisao')
    }
  }, [])

  // ─── Edit helpers for analysis data ────────────────────────────────────────
  const updateAnalysisField = useCallback((path: string[], value: string) => {
    if (!analysisData) return
    const clone = JSON.parse(JSON.stringify(analysisData)) as CoordenadorResponse
    let obj: Record<string, unknown> = clone as unknown as Record<string, unknown>
    for (let i = 0; i < path.length - 1; i++) {
      const key = path[i]
      if (obj[key] && typeof obj[key] === 'object') {
        obj = obj[key] as Record<string, unknown>
      } else {
        return
      }
    }
    obj[path[path.length - 1]] = value
    setAnalysisData(clone)
  }, [analysisData])

  // ─── Navigate ──────────────────────────────────────────────────────────────
  const navTo = useCallback((screen: Screen) => {
    setCurrentScreen(screen)
    setAnalyzeError(null)
    setGenerateError(null)
    setGenerateSuccess(null)
  }, [])

  // ─── Sidebar nav items ────────────────────────────────────────────────────
  const navItems: { screen: Screen; icon: React.ReactNode; label: string }[] = [
    { screen: 'dashboard', icon: <FiHome className="w-5 h-5" />, label: 'Dashboard' },
    { screen: 'nova-analise', icon: <FiPlus className="w-5 h-5" />, label: 'Nova Analise' },
    { screen: 'historico', icon: <FiList className="w-5 h-5" />, label: 'Historico' }
  ]

  // ─── RENDER ────────────────────────────────────────────────────────────────

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex">
        {/* ─── Sidebar ──────────────────────────────────────────────── */}
        <aside className={cn('h-screen sticky top-0 flex flex-col bg-card border-r border-border/30 shadow-sm transition-all duration-300 z-30', sidebarOpen ? 'w-64' : 'w-16')}>
          <div className="flex items-center gap-3 p-4 border-b border-border/30">
            <button type="button" onClick={() => setSidebarOpen(!sidebarOpen)} className="p-1.5 rounded-lg hover:bg-secondary/50 transition-colors">
              <FiMenu className="w-5 h-5 text-foreground" />
            </button>
            {sidebarOpen && (
              <div className="flex items-center gap-2 overflow-hidden">
                <FiShield className="w-6 h-6 text-primary shrink-0" />
                <span className="font-serif font-bold text-base truncate">Renovacao</span>
              </div>
            )}
          </div>
          <nav className="flex-1 py-4 space-y-1 px-2">
            {navItems.map(item => (
              <button
                key={item.screen}
                type="button"
                onClick={() => navTo(item.screen)}
                className={cn('w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors', currentScreen === item.screen ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-secondary/50')}
              >
                {item.icon}
                {sidebarOpen && <span className="truncate">{item.label}</span>}
              </button>
            ))}
          </nav>
          {sidebarOpen && (
            <div className="p-4 border-t border-border/30">
              <div className="flex items-center justify-between mb-1">
                <Label htmlFor="sample-toggle" className="text-xs text-muted-foreground cursor-pointer">Dados de Exemplo</Label>
                <Switch id="sample-toggle" checked={sampleMode} onCheckedChange={setSampleMode} />
              </div>
            </div>
          )}
        </aside>

        {/* ─── Main Content ─────────────────────────────────────────── */}
        <main className="flex-1 min-h-screen overflow-y-auto">
          {/* ─── DASHBOARD ─────────────────────────────────────────── */}
          {currentScreen === 'dashboard' && (
            <div className="max-w-6xl mx-auto p-6 space-y-6">
              {/* Header */}
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <h1 className="font-serif text-3xl font-bold text-foreground">Renovacao Inteligente de Apolices</h1>
                  <p className="text-muted-foreground text-sm mt-1">Assistente do Corretor de Seguros — Analise, proposta e relatorio automatizados</p>
                </div>
                <Button onClick={() => navTo('nova-analise')} className="gap-2 shrink-0">
                  <FiPlus className="w-4 h-4" />
                  Nova Analise de Renovacao
                </Button>
              </div>

              {/* Stats Row */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-primary/10">
                      <FiFileText className="w-5 h-5 text-primary" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold font-serif">{displayAnalyses.length}</p>
                      <p className="text-xs text-muted-foreground">Total de Analises</p>
                    </div>
                  </CardContent>
                </Card>
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-yellow-100">
                      <FiClock className="w-5 h-5 text-yellow-700" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold font-serif">{displayAnalyses.filter(a => a.status === 'pendente').length}</p>
                      <p className="text-xs text-muted-foreground">Pendentes</p>
                    </div>
                  </CardContent>
                </Card>
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-4 flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-green-100">
                      <FiCheck className="w-5 h-5 text-green-700" />
                    </div>
                    <div>
                      <p className="text-2xl font-bold font-serif">{displayAnalyses.filter(a => a.status === 'relatorio_gerado').length}</p>
                      <p className="text-xs text-muted-foreground">Relatorios Gerados</p>
                    </div>
                  </CardContent>
                </Card>
              </div>

              {/* Search & Filter */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por cliente ou seguradora..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">Todos os Status</option>
                  <option value="pendente">Pendente</option>
                  <option value="analisado">Analisado</option>
                  <option value="relatorio_gerado">Relatorio Gerado</option>
                </select>
              </div>

              {/* Analysis Cards */}
              {filteredAnalyses.length === 0 ? (
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-12 text-center">
                    <FiShield className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
                    <h3 className="font-serif text-lg font-semibold text-foreground mb-2">Nenhuma analise encontrada</h3>
                    <p className="text-sm text-muted-foreground mb-4">
                      {sampleMode ? 'Nenhum resultado para o filtro aplicado.' : 'Comece criando sua primeira analise de renovacao de apolice.'}
                    </p>
                    {!sampleMode && (
                      <Button onClick={() => navTo('nova-analise')} variant="outline" className="gap-2">
                        <FiPlus className="w-4 h-4" />
                        Criar Nova Analise
                      </Button>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredAnalyses.map(a => (
                    <Card key={a.id} className="border border-border/30 shadow-sm hover:shadow-md transition-shadow cursor-pointer" onClick={() => handleViewAnalysis(a)}>
                      <CardContent className="p-5">
                        <div className="flex items-start justify-between mb-3">
                          <div className="flex-1 min-w-0">
                            <h3 className="font-serif font-semibold text-base truncate">{a.clientName}</h3>
                            <p className="text-xs text-muted-foreground truncate">{a.seguradora}</p>
                          </div>
                          <Badge className={cn('text-xs shrink-0 ml-2 border', statusColor(a.status))}>
                            {statusLabel(a.status)}
                          </Badge>
                        </div>
                        <Separator className="bg-border/20 my-3" />
                        <div className="flex items-center justify-between text-xs text-muted-foreground">
                          <div className="flex items-center gap-1.5">
                            <FiClock className="w-3.5 h-3.5" />
                            <span>Venc: {a.dataVencimento}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <FiBarChart2 className="w-3.5 h-3.5" />
                            <span>{new Date(a.dataAnalise).toLocaleDateString('pt-BR')}</span>
                          </div>
                        </div>
                        {a.pdfUrl && (
                          <div className="mt-3">
                            <a href={a.pdfUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline">
                              <FiDownload className="w-3.5 h-3.5" />
                              Baixar PDF
                            </a>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}

              {/* Agent Info */}
              <AgentInfoFooter activeAgentId={activeAgentId} />
              <AgentActivityPanel {...agentActivity} />
            </div>
          )}

          {/* ─── NOVA ANALISE ──────────────────────────────────────── */}
          {currentScreen === 'nova-analise' && (
            <div className="max-w-3xl mx-auto p-6 space-y-6">
              <button type="button" onClick={() => navTo('dashboard')} className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors mb-2">
                <FiArrowLeft className="w-4 h-4" />
                Voltar ao Dashboard
              </button>

              <div>
                <h1 className="font-serif text-2xl font-bold">Nova Analise de Renovacao</h1>
                <p className="text-sm text-muted-foreground mt-1">Envie os documentos da apolice e inicie a analise automatizada</p>
              </div>

              {/* Upload Zone */}
              <Card className="border border-border/30 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg font-serif flex items-center gap-2">
                    <FiUpload className="w-5 h-5 text-primary" />
                    Documentos da Apolice
                  </CardTitle>
                  <CardDescription>Envie os PDFs da apolice atual, endossos e documentos relacionados</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-border/50 rounded-lg p-8 text-center cursor-pointer hover:border-primary/50 hover:bg-secondary/20 transition-colors"
                  >
                    <FiUpload className="w-10 h-10 text-muted-foreground/40 mx-auto mb-3" />
                    <p className="text-sm font-medium text-foreground mb-1">Arraste arquivos ou clique para selecionar</p>
                    <p className="text-xs text-muted-foreground">PDF, DOCX, TXT - Maximo 10MB por arquivo</p>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.docx,.txt"
                      multiple
                      className="hidden"
                      onChange={(e) => {
                        if (e.target.files?.length) {
                          handleFileUpload(e.target.files)
                          e.target.value = ''
                        }
                      }}
                    />
                  </div>

                  {uploading && (
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <FiRefreshCw className="w-4 h-4 animate-spin" />
                      Enviando arquivo...
                    </div>
                  )}

                  {uploadError && (
                    <div className="flex items-start gap-2 p-3 bg-red-50 text-red-700 rounded-lg text-sm border border-red-200">
                      <FiAlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                      <span>{uploadError}</span>
                    </div>
                  )}

                  {uploadedFiles.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-sm font-medium">{uploadedFiles.length} arquivo(s) enviado(s)</p>
                      {uploadedFiles.map((f, idx) => (
                        <div key={idx} className="flex items-center justify-between bg-secondary/30 rounded-lg px-3 py-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <FiFileText className="w-4 h-4 text-primary shrink-0" />
                            <span className="text-sm truncate">{f.name}</span>
                            <span className="text-xs text-muted-foreground shrink-0">{formatFileSize(f.size)}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setUploadedFiles(prev => prev.filter((_, i) => i !== idx))}
                            className="p-1 hover:bg-destructive/10 rounded transition-colors shrink-0"
                          >
                            <FiTrash2 className="w-3.5 h-3.5 text-destructive" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Client Info */}
              <Card className="border border-border/30 shadow-sm">
                <CardHeader className="pb-3">
                  <CardTitle className="text-lg font-serif flex items-center gap-2">
                    <FiEdit3 className="w-5 h-5 text-primary" />
                    Informacoes do Cliente
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <Label htmlFor="client-name" className="text-sm">Nome do Cliente *</Label>
                    <Input
                      id="client-name"
                      placeholder="Ex: Industrias Silva Ltda"
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      className="mt-1"
                    />
                  </div>
                  <div>
                    <Label htmlFor="observations" className="text-sm">Observacoes adicionais</Label>
                    <Textarea
                      id="observations"
                      placeholder="Informacoes extras sobre a renovacao, preferencias do cliente, etc."
                      value={observations}
                      onChange={(e) => setObservations(e.target.value)}
                      rows={3}
                      className="mt-1"
                    />
                  </div>
                </CardContent>
              </Card>

              {/* Analyze Error */}
              {analyzeError && (
                <div className="flex items-start gap-2 p-4 bg-red-50 text-red-700 rounded-lg text-sm border border-red-200">
                  <FiAlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{analyzeError}</span>
                </div>
              )}

              {/* Analyze Progress */}
              {analyzing && (
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-6 space-y-4">
                    <div className="flex items-center gap-3">
                      <FiRefreshCw className="w-5 h-5 text-primary animate-spin" />
                      <span className="font-serif font-semibold">Analisando Apolice...</span>
                    </div>
                    <Progress value={analyzeProgress} className="h-2" />
                    <p className="text-xs text-muted-foreground">
                      {analyzeProgress < 30 ? 'Extraindo dados do documento...' :
                        analyzeProgress < 60 ? 'Analisando coberturas e sinistralidade...' :
                          analyzeProgress < 85 ? 'Gerando propostas de melhoria...' :
                            'Finalizando analise...'}
                    </p>
                    <div className="grid grid-cols-2 gap-3">
                      <Skeleton className="h-20 rounded-lg" />
                      <Skeleton className="h-20 rounded-lg" />
                      <Skeleton className="h-16 rounded-lg" />
                      <Skeleton className="h-16 rounded-lg" />
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Analyze Button */}
              {!analyzing && (
                <Button
                  onClick={handleAnalyze}
                  className="w-full gap-2 h-12 text-base"
                  disabled={uploadedFiles.length === 0 || !clientName.trim()}
                >
                  <FiShield className="w-5 h-5" />
                  Analisar Apolice
                </Button>
              )}

              <AgentInfoFooter activeAgentId={activeAgentId} />
              <AgentActivityPanel {...agentActivity} />
            </div>
          )}

          {/* ─── REVISAO ───────────────────────────────────────────── */}
          {currentScreen === 'revisao' && (
            <div className="max-w-5xl mx-auto p-6 space-y-6">
              {/* Sticky Header */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sticky top-0 bg-background/95 backdrop-blur-sm z-10 py-3 -mx-6 px-6 border-b border-border/20">
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => navTo('dashboard')} className="p-2 rounded-lg hover:bg-secondary/50 transition-colors">
                    <FiArrowLeft className="w-5 h-5" />
                  </button>
                  <div>
                    <h1 className="font-serif text-xl font-bold">{currentClientName || 'Revisao da Analise'}</h1>
                    <p className="text-xs text-muted-foreground">Revise, edite e gere o relatorio</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {pdfUrl && (
                    <a href={pdfUrl} target="_blank" rel="noopener noreferrer">
                      <Button variant="outline" className="gap-2">
                        <FiDownload className="w-4 h-4" />
                        Baixar PDF
                      </Button>
                    </a>
                  )}
                  <Button onClick={handleGenerateReport} disabled={generating || !analysisData} className="gap-2">
                    {generating ? <FiRefreshCw className="w-4 h-4 animate-spin" /> : <FiFileText className="w-4 h-4" />}
                    {generating ? 'Gerando...' : 'Gerar Relatorio PDF'}
                  </Button>
                </div>
              </div>

              {/* Report Success/Error */}
              {generateSuccess && (
                <div className="flex items-start gap-2 p-4 bg-green-50 text-green-700 rounded-lg text-sm border border-green-200">
                  <FiCheck className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{generateSuccess}</span>
                </div>
              )}
              {generateError && (
                <div className="flex items-start gap-2 p-4 bg-red-50 text-red-700 rounded-lg text-sm border border-red-200">
                  <FiAlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>{generateError}</span>
                </div>
              )}

              {/* Analysis Content */}
              {analysisData ? (
                <div className="space-y-4">
                  {/* Resumo Geral */}
                  {analysisData?.situacao_atual?.resumo && (
                    <Card className="border border-primary/20 shadow-sm bg-primary/5">
                      <CardContent className="p-5">
                        <div className="flex items-center gap-2 mb-2">
                          <FiShield className="w-5 h-5 text-primary" />
                          <span className="font-serif font-semibold text-base">Resumo da Situacao Atual</span>
                        </div>
                        {renderMarkdown(analysisData.situacao_atual.resumo)}
                      </CardContent>
                    </Card>
                  )}

                  {/* Section 1: Dados Cadastrais e Vigencia */}
                  <CollapsibleSection title="Dados Cadastrais e Vigencia" icon={<FiFileText className="w-5 h-5 text-primary" />}>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      <div>
                        <h4 className="font-serif font-semibold text-sm mb-3 text-muted-foreground uppercase tracking-wide">Dados Cadastrais</h4>
                        <div className="space-y-3">
                          <div>
                            <span className="text-xs text-muted-foreground">Nome do Segurado</span>
                            <EditableField value={analysisData?.situacao_atual?.dados_cadastrais?.nome_segurado ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'dados_cadastrais', 'nome_segurado'], v)} />
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground">CPF/CNPJ</span>
                            <EditableField value={analysisData?.situacao_atual?.dados_cadastrais?.cpf_cnpj ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'dados_cadastrais', 'cpf_cnpj'], v)} />
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground">Endereco</span>
                            <EditableField value={analysisData?.situacao_atual?.dados_cadastrais?.endereco ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'dados_cadastrais', 'endereco'], v)} />
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground">Contato</span>
                            <EditableField value={analysisData?.situacao_atual?.dados_cadastrais?.contato ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'dados_cadastrais', 'contato'], v)} />
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground">Corretor</span>
                            <EditableField value={analysisData?.situacao_atual?.dados_cadastrais?.corretor ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'dados_cadastrais', 'corretor'], v)} />
                          </div>
                        </div>
                      </div>
                      <div>
                        <h4 className="font-serif font-semibold text-sm mb-3 text-muted-foreground uppercase tracking-wide">Vigencia</h4>
                        <div className="space-y-3">
                          <div>
                            <span className="text-xs text-muted-foreground">Numero da Apolice</span>
                            <EditableField value={analysisData?.situacao_atual?.vigencia?.numero_apolice ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'vigencia', 'numero_apolice'], v)} />
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground">Seguradora</span>
                            <EditableField value={analysisData?.situacao_atual?.vigencia?.seguradora ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'vigencia', 'seguradora'], v)} />
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground">Data de Inicio</span>
                            <EditableField value={analysisData?.situacao_atual?.vigencia?.data_inicio ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'vigencia', 'data_inicio'], v)} />
                          </div>
                          <div>
                            <span className="text-xs text-muted-foreground">Data de Termino</span>
                            <EditableField value={analysisData?.situacao_atual?.vigencia?.data_termino ?? ''} onChange={(v) => updateAnalysisField(['situacao_atual', 'vigencia', 'data_termino'], v)} />
                          </div>
                        </div>
                      </div>
                    </div>
                  </CollapsibleSection>

                  {/* Section 2: Coberturas Atuais */}
                  <CollapsibleSection title="Coberturas Atuais" icon={<FiShield className="w-5 h-5 text-primary" />}>
                    {Array.isArray(analysisData?.situacao_atual?.coberturas) && analysisData.situacao_atual.coberturas.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-border/30">
                              <th className="text-left py-2 pr-4 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Cobertura</th>
                              <th className="text-left py-2 pr-4 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Valor</th>
                              <th className="text-left py-2 pr-4 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Premio</th>
                              <th className="text-left py-2 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Franquia</th>
                            </tr>
                          </thead>
                          <tbody>
                            {analysisData.situacao_atual.coberturas.map((cob, idx) => (
                              <tr key={idx} className="border-b border-border/15 last:border-0">
                                <td className="py-2.5 pr-4 font-medium">{cob?.nome ?? '---'}</td>
                                <td className="py-2.5 pr-4">{cob?.valor_cobertura ?? '---'}</td>
                                <td className="py-2.5 pr-4">{cob?.premio ?? '---'}</td>
                                <td className="py-2.5">{cob?.franquia ?? '---'}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">Nenhuma cobertura identificada.</p>
                    )}
                  </CollapsibleSection>

                  {/* Section 3: Sinistralidade */}
                  <CollapsibleSection title="Historico de Sinistralidade" icon={<FiBarChart2 className="w-5 h-5 text-primary" />}>
                    <div className="space-y-4">
                      {analysisData?.sinistralidade?.resumo && (
                        <div className="text-sm">{renderMarkdown(analysisData.sinistralidade.resumo)}</div>
                      )}
                      <div className="flex flex-wrap gap-3">
                        {analysisData?.sinistralidade?.taxa_sinistralidade && (
                          <Badge variant="outline" className="text-sm py-1 px-3">
                            Taxa: {analysisData.sinistralidade.taxa_sinistralidade}
                          </Badge>
                        )}
                      </div>
                      {Array.isArray(analysisData?.sinistralidade?.sinistros) && analysisData.sinistralidade.sinistros.length > 0 ? (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {analysisData.sinistralidade.sinistros.map((sin, idx) => (
                            <Card key={idx} className="border border-border/20 shadow-none">
                              <CardContent className="p-4 space-y-2">
                                <div className="flex items-center justify-between">
                                  <Badge variant="outline" className="text-xs">{sin?.tipo ?? 'N/A'}</Badge>
                                  <span className="text-xs text-muted-foreground">{sin?.data ?? ''}</span>
                                </div>
                                <p className="text-sm">{sin?.descricao ?? ''}</p>
                                <div className="flex items-center justify-between text-xs">
                                  <span className="font-medium">{sin?.valor ?? ''}</span>
                                  <Badge className={cn('text-xs', (sin?.status ?? '').toLowerCase() === 'pago' ? 'bg-green-100 text-green-800' : 'bg-blue-100 text-blue-800')}>
                                    {sin?.status ?? ''}
                                  </Badge>
                                </div>
                              </CardContent>
                            </Card>
                          ))}
                        </div>
                      ) : (
                        <p className="text-sm text-muted-foreground">Nenhum sinistro registrado.</p>
                      )}
                      {analysisData?.sinistralidade?.impacto && (
                        <div className="p-3 bg-secondary/30 rounded-lg">
                          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Impacto</span>
                          <div className="text-sm mt-1">{renderMarkdown(analysisData.sinistralidade.impacto)}</div>
                        </div>
                      )}
                    </div>
                  </CollapsibleSection>

                  {/* Section 4: Proposta 1 */}
                  {analysisData?.proposta_1 && (
                    <CollapsibleSection title={analysisData.proposta_1?.titulo ?? 'Proposta 1'} icon={<FiChevronRight className="w-5 h-5 text-primary" />}>
                      <div className="space-y-4">
                        {analysisData.proposta_1?.descricao && (
                          <div className="text-sm">{renderMarkdown(analysisData.proposta_1.descricao)}</div>
                        )}
                        {Array.isArray(analysisData.proposta_1?.coberturas_propostas) && analysisData.proposta_1.coberturas_propostas.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b border-border/30">
                                  <th className="text-left py-2 pr-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Cobertura</th>
                                  <th className="text-left py-2 pr-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Valor Atual</th>
                                  <th className="text-left py-2 pr-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Valor Proposto</th>
                                  <th className="text-left py-2 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Justificativa</th>
                                </tr>
                              </thead>
                              <tbody>
                                {analysisData.proposta_1.coberturas_propostas.map((cp, idx) => (
                                  <tr key={idx} className="border-b border-border/15 last:border-0">
                                    <td className="py-2.5 pr-3 font-medium">{cp?.nome ?? '---'}</td>
                                    <td className="py-2.5 pr-3">{cp?.valor_atual ?? '---'}</td>
                                    <td className="py-2.5 pr-3 font-semibold text-primary">{cp?.valor_proposto ?? '---'}</td>
                                    <td className="py-2.5 text-xs text-muted-foreground">{cp?.justificativa ?? ''}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {analysisData.proposta_1?.justificativa_tecnica && (
                          <div className="p-3 bg-secondary/30 rounded-lg">
                            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Justificativa Tecnica</span>
                            <div className="text-sm mt-1">{renderMarkdown(analysisData.proposta_1.justificativa_tecnica)}</div>
                          </div>
                        )}
                      </div>
                    </CollapsibleSection>
                  )}

                  {/* Section 5: Proposta 2 */}
                  {analysisData?.proposta_2 && (
                    <CollapsibleSection title={analysisData.proposta_2?.titulo ?? 'Proposta 2'} icon={<FiChevronRight className="w-5 h-5 text-primary" />}>
                      <div className="space-y-4">
                        {analysisData.proposta_2?.descricao && (
                          <div className="text-sm">{renderMarkdown(analysisData.proposta_2.descricao)}</div>
                        )}
                        {Array.isArray(analysisData.proposta_2?.coberturas_propostas) && analysisData.proposta_2.coberturas_propostas.length > 0 && (
                          <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b border-border/30">
                                  <th className="text-left py-2 pr-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Cobertura</th>
                                  <th className="text-left py-2 pr-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Valor Atual</th>
                                  <th className="text-left py-2 pr-3 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Valor Proposto</th>
                                  <th className="text-left py-2 font-semibold text-muted-foreground text-xs uppercase tracking-wide">Justificativa</th>
                                </tr>
                              </thead>
                              <tbody>
                                {analysisData.proposta_2.coberturas_propostas.map((cp, idx) => (
                                  <tr key={idx} className="border-b border-border/15 last:border-0">
                                    <td className="py-2.5 pr-3 font-medium">{cp?.nome ?? '---'}</td>
                                    <td className="py-2.5 pr-3">{cp?.valor_atual ?? '---'}</td>
                                    <td className="py-2.5 pr-3 font-semibold text-primary">{cp?.valor_proposto ?? '---'}</td>
                                    <td className="py-2.5 text-xs text-muted-foreground">{cp?.justificativa ?? ''}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                        {analysisData.proposta_2?.justificativa_tecnica && (
                          <div className="p-3 bg-secondary/30 rounded-lg">
                            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Justificativa Tecnica</span>
                            <div className="text-sm mt-1">{renderMarkdown(analysisData.proposta_2.justificativa_tecnica)}</div>
                          </div>
                        )}
                      </div>
                    </CollapsibleSection>
                  )}

                  {/* Section 6: Recomendacoes */}
                  <CollapsibleSection title="Recomendacoes Personalizadas" icon={<FiAlertTriangle className="w-5 h-5 text-primary" />}>
                    {Array.isArray(analysisData?.recomendacoes) && analysisData.recomendacoes.length > 0 ? (
                      <div className="space-y-3">
                        {analysisData.recomendacoes.map((rec, idx) => (
                          <div key={idx} className="flex items-start gap-3 p-3 bg-secondary/20 rounded-lg">
                            <Badge className={cn('text-xs shrink-0 mt-0.5 border', priorityColor(rec?.prioridade ?? ''))}>
                              {rec?.prioridade ?? 'N/A'}
                            </Badge>
                            <div className="flex-1 min-w-0">
                              <h5 className="font-semibold text-sm">{rec?.titulo ?? ''}</h5>
                              <p className="text-sm text-muted-foreground mt-0.5">{rec?.descricao ?? ''}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">Nenhuma recomendacao disponivel.</p>
                    )}
                  </CollapsibleSection>
                </div>
              ) : (
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-12 text-center">
                    <FiShield className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
                    <h3 className="font-serif text-lg font-semibold mb-2">Nenhuma analise carregada</h3>
                    <p className="text-sm text-muted-foreground mb-4">Realize uma nova analise ou selecione uma do historico.</p>
                    <Button onClick={() => navTo('nova-analise')} variant="outline" className="gap-2">
                      <FiPlus className="w-4 h-4" />
                      Nova Analise
                    </Button>
                  </CardContent>
                </Card>
              )}

              {/* PDF Download Card */}
              {pdfUrl && (
                <Card className="border border-green-200 shadow-sm bg-green-50/50">
                  <CardContent className="p-5 flex items-center gap-4">
                    <div className="p-3 rounded-lg bg-green-100">
                      <FiDownload className="w-6 h-6 text-green-700" />
                    </div>
                    <div className="flex-1">
                      <h4 className="font-serif font-semibold text-sm">Relatorio PDF Disponivel</h4>
                      <p className="text-xs text-muted-foreground">Clique para baixar o relatorio profissional de renovacao</p>
                    </div>
                    <a href={pdfUrl} target="_blank" rel="noopener noreferrer">
                      <Button variant="default" className="gap-2">
                        <FiDownload className="w-4 h-4" />
                        Baixar
                      </Button>
                    </a>
                  </CardContent>
                </Card>
              )}

              <AgentInfoFooter activeAgentId={activeAgentId} />
              <AgentActivityPanel {...agentActivity} />
            </div>
          )}

          {/* ─── HISTORICO ─────────────────────────────────────────── */}
          {currentScreen === 'historico' && (
            <div className="max-w-6xl mx-auto p-6 space-y-6">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                  <h1 className="font-serif text-2xl font-bold">Historico de Renovacoes</h1>
                  <p className="text-sm text-muted-foreground mt-1">Todas as analises realizadas</p>
                </div>
                <Button onClick={() => navTo('nova-analise')} className="gap-2 shrink-0">
                  <FiPlus className="w-4 h-4" />
                  Nova Analise
                </Button>
              </div>

              {/* Search */}
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por cliente..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-10 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="all">Todos os Status</option>
                  <option value="pendente">Pendente</option>
                  <option value="analisado">Analisado</option>
                  <option value="relatorio_gerado">Relatorio Gerado</option>
                </select>
              </div>

              {/* Table */}
              {filteredAnalyses.length === 0 ? (
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-12 text-center">
                    <FiList className="w-12 h-12 text-muted-foreground/30 mx-auto mb-4" />
                    <h3 className="font-serif text-lg font-semibold mb-2">Nenhuma analise no historico</h3>
                    <p className="text-sm text-muted-foreground mb-4">
                      {sampleMode ? 'Nenhum resultado para o filtro aplicado.' : 'As analises concluidas aparecerao aqui.'}
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <Card className="border border-border/30 shadow-sm overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-secondary/40 border-b border-border/30">
                          <th className="text-left py-3 px-4 font-semibold text-xs uppercase tracking-wide text-muted-foreground">Cliente</th>
                          <th className="text-left py-3 px-4 font-semibold text-xs uppercase tracking-wide text-muted-foreground hidden md:table-cell">Seguradora</th>
                          <th className="text-left py-3 px-4 font-semibold text-xs uppercase tracking-wide text-muted-foreground hidden sm:table-cell">Data</th>
                          <th className="text-left py-3 px-4 font-semibold text-xs uppercase tracking-wide text-muted-foreground">Status</th>
                          <th className="text-right py-3 px-4 font-semibold text-xs uppercase tracking-wide text-muted-foreground">Acoes</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredAnalyses.map(a => (
                          <tr key={a.id} className="border-b border-border/15 last:border-0 hover:bg-secondary/20 transition-colors">
                            <td className="py-3 px-4 font-medium">{a.clientName}</td>
                            <td className="py-3 px-4 hidden md:table-cell text-muted-foreground">{a.seguradora}</td>
                            <td className="py-3 px-4 hidden sm:table-cell text-muted-foreground">{new Date(a.dataAnalise).toLocaleDateString('pt-BR')}</td>
                            <td className="py-3 px-4">
                              <Badge className={cn('text-xs border', statusColor(a.status))}>
                                {statusLabel(a.status)}
                              </Badge>
                            </td>
                            <td className="py-3 px-4 text-right">
                              <div className="flex items-center justify-end gap-2">
                                {a.data && (
                                  <Button size="sm" variant="outline" onClick={() => handleViewAnalysis(a)} className="gap-1 text-xs h-8">
                                    <FiSearch className="w-3 h-3" />
                                    Ver
                                  </Button>
                                )}
                                {a.pdfUrl && (
                                  <a href={a.pdfUrl} target="_blank" rel="noopener noreferrer">
                                    <Button size="sm" variant="outline" className="gap-1 text-xs h-8">
                                      <FiDownload className="w-3 h-3" />
                                      PDF
                                    </Button>
                                  </a>
                                )}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="gap-1 text-xs h-8"
                                  onClick={() => {
                                    setClientName(a.clientName)
                                    navTo('nova-analise')
                                  }}
                                >
                                  <FiRefreshCw className="w-3 h-3" />
                                  Refazer
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              )}

              <AgentInfoFooter activeAgentId={activeAgentId} />
              <AgentActivityPanel {...agentActivity} />
            </div>
          )}
        </main>
      </div>
    </ErrorBoundary>
  )
}
