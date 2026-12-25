/* Agent-Zotero — Independent Companion Sidebar Controller */

(function () {
  "use strict";

  const state = {
    bridge: null,
    md: null,
    itemKey: "",
    title: "",
    isVirtualScope: false,
    scopeKind: "item",
    literatureReviewLabel: "综述",
    batchParsePrompt: null,
    batchParse: null,
    sessions: [],
    activeSessionId: "",
    messages: [],
    pendingQuote: null,
    citeIndex: null,
    itemTitleCache: Object.create(null),
    streaming: false,
    statusText: "已就绪",
    presets: {},
    quickPrompts: [],
    paperPrompts: [],
    backend: "claude",
    model: "",
    thinking: "",
    modelChoices: [],
    modelsLoading: false,
    modelFetchSeq: 0,
    thinkingOptions: [""],
    customTemplate: "",
    renameTargetId: "",
    renamingByAi: false,
    scrollPositions: Object.create(null),
    lastRenderedMsgCount: 0,
    forceScrollBottomOnce: false,
    restoringScroll: false,
    scrollRestoreRaf: 0,
    activeTurnIdx: 0,
  };

  const THINKING_LABELS = {
    "": "思考",
    off: "关",
    minimal: "极低",
    low: "低",
    medium: "中",
    high: "高",
    xhigh: "超高",
    max: "最大",
  };

  function getCustomInitial(template) {
    const firstTok = String(template || "").trim().split(/\s+/)[0] || "";
    const base = firstTok.split(/[\\/]/).pop() || "";
    const m = base.match(/[a-zA-Z0-9\u4e00-\u9fff]/);
    return m ? m[0].toUpperCase() : "C";
  }

  // Official brand SVG paths (Simple Icons / LobeHub / thesvg.org / Devicons)
  // Always inject explicit width/height attributes so icons never stretch if CSS is delayed.
  const CLI_ICON_INNER = {
    // Anthropic Claude starburst (#D97757)
    claude: {
      vb: "0 0 24 24",
      body: '<path fill="#d97757" d="m4.714 15.956l4.718-2.648l.079-.23l-.08-.128h-.23l-.79-.048l-2.695-.073l-2.337-.097l-2.265-.122l-.57-.121l-.535-.704l.055-.353l.48-.321l.685.06l1.518.104l2.277.157l1.651.098l2.447.255h.389l.054-.158l-.133-.097l-.103-.098l-2.356-1.596l-2.55-1.688l-1.336-.972l-.722-.491L2 6.223l-.158-1.008l.656-.722l.88.06l.224.061l.893.686l1.906 1.476l2.49 1.833l.364.304l.146-.104l.018-.072l-.164-.274l-1.354-2.446l-1.445-2.49l-.644-1.032l-.17-.619a3 3 0 0 1-.103-.729L6.287.133L6.7 0l.995.134l.42.364l.619 1.415L9.735 4.14l1.555 3.03l.455.898l.243.832l.09.255h.159V9.01l.127-1.706l.237-2.095l.23-2.695l.08-.76l.376-.91l.747-.492l.583.28l.48.685l-.067.444l-.286 1.851l-.558 2.903l-.365 1.942h.213l.243-.242l.983-1.306l1.652-2.064l.728-.82l.85-.904l.547-.431h1.032l.759 1.129l-.34 1.166l-1.063 1.347l-.88 1.142l-1.263 1.7l-.79 1.36l.074.11l.188-.02l2.853-.606l1.542-.28l1.84-.315l.832.388l.09.395l-.327.807l-1.967.486l-2.307.462l-3.436.813l-.043.03l.049.061l1.548.146l.662.036h1.62l3.018.225l.79.522l.473.638l-.08.485l-1.213.62l-1.64-.389l-3.825-.91l-1.31-.329h-.183v.11l1.093 1.068l2.003 1.81l2.508 2.33l.127.578l-.321.455l-.34-.049l-2.204-1.657l-.85-.747l-1.925-1.62h-.127v.17l.443.649l2.343 3.521l.122 1.08l-.17.353l-.607.213l-.668-.122l-1.372-1.924l-1.415-2.168l-1.141-1.943l-.14.08l-.674 7.254l-.316.37l-.728.28l-.607-.461l-.322-.747l.322-1.476l.388-1.924l.316-1.53l.285-1.9l.17-.632l-.012-.042l-.14.018l-1.432 1.967l-2.18 2.945l-1.724 1.845l-.413.164l-.716-.37l.066-.662l.401-.589l2.386-3.036l1.439-1.882l.929-1.086l-.006-.158h-.055L4.138 18.56l-1.13.146l-.485-.456l.06-.746l.231-.243l1.907-1.312Z"/>',
    },
    // Official OpenAI Codex cloud + prompt mark (LobeHub raw codex.svg)
    codex: {
      vb: "0 0 24 24",
      body: '<path fill="currentColor" fill-rule="evenodd" clip-rule="evenodd" d="M8.086.457a6.105 6.105 0 013.046-.415c1.333.153 2.521.72 3.564 1.7a.117.117 0 00.107.029c1.408-.346 2.762-.224 4.061.366l.063.03.154.076c1.357.703 2.33 1.77 2.918 3.198.278.679.418 1.388.421 2.126a5.655 5.655 0 01-.18 1.631.167.167 0 00.04.155 5.982 5.982 0 011.578 2.891c.385 1.901-.01 3.615-1.183 5.14l-.182.22a6.063 6.063 0 01-2.934 1.851.162.162 0 00-.108.102c-.255.736-.511 1.364-.987 1.992-1.199 1.582-2.962 2.462-4.948 2.451-1.583-.008-2.986-.587-4.21-1.736a.145.145 0 00-.14-.032c-.518.167-1.04.191-1.604.185a5.924 5.924 0 01-2.595-.622 6.058 6.058 0 01-2.146-1.781c-.203-.269-.404-.522-.551-.821a7.74 7.74 0 01-.495-1.283 6.11 6.11 0 01-.017-3.064.166.166 0 00.008-.074.115.115 0 00-.037-.064 5.958 5.958 0 01-1.38-2.202 5.196 5.196 0 01-.333-1.589 6.915 6.915 0 01.188-2.132c.45-1.484 1.309-2.648 2.577-3.493.282-.188.55-.334.802-.438.286-.12.573-.22.861-.304a.129.129 0 00.087-.087A6.016 6.016 0 015.635 2.31C6.315 1.464 7.132.846 8.086.457zm-.804 7.85a.848.848 0 00-1.473.842l1.694 2.965-1.688 2.848a.849.849 0 001.46.864l1.94-3.272a.849.849 0 00.007-.854l-1.94-3.393zm5.446 6.24a.849.849 0 000 1.695h4.848a.849.849 0 000-1.696h-4.848z"/>',
    },
    // Google Gemini 4-point spark
    gemini: {
      vb: "0 0 24 24",
      body: '<defs><linearGradient id="az-gem-__ID__" x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stop-color="#4285f4"/><stop offset="55%" stop-color="#9b72cb"/><stop offset="100%" stop-color="#d96570"/></linearGradient></defs><path fill="url(#az-gem-__ID__)" d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"/>',
    },
    // DeepSeek / DSH whale outline
    dsh: {
      vb: "0 0 24 24",
      body: '<path d="M20.725 6.166a2.42 2.42 0 0 0-1.771.786c-.216-1.023-.859-1.324-1.593-1.665c-.465-.216-.659-.696-.722-1.043c-.024-.133-.133-.24-.268-.24c-.134 0-.262.055-.326.173c-.14.25-.354.8-.373 1.81c-.029 1.503 1.21 2.662 1.834 3.053c-.064.37-.29.942-.395 1.182a4.9 4.9 0 0 1-1.87-1.234c-.958-1.043-1.738-1.781-2.756-2.503s-.337-1.583.09-1.788s.103-.415-.962-.379c-.853.029-2.067.53-2.567.777c-.51-.162-1.572-.194-2.038-.19C2.425 4.905 1 8.98 1 11c0 6.086 4.873 9 8.373 9c3.958 0 5.345-1.614 5.345-1.614c.164.101.76.316 1.838.362c1.349.057 1.851-.324 1.89-.617s-.179-.4-.37-.49c-.19-.089-.49-.26-1.055-.445c-.453-.147-.657-.308-.702-.37c2.73-2.472 3.23-5.935 3.153-7.407c2.112-.082 2.943-1.488 3.217-2.2c.28-.726.454-1.716.164-1.94c-.232-.18-.426.036-.494.167c-.372.396-.644.719-1.635.719zm-8.725 4.402s.876-.27 1.645.255c1.041.71 1.355 1.676 1.355 1.676m-1.5 4s-1.041-.507-2.604-2.539c-1.878-2.44-3.647-5.074-7.367-4.213c0 0-.029 5.25 4.971 6.752" fill="none" stroke="#4d6bfe" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"/>',
    },
    // Qwen official pinwheel hexagon
    qwen: {
      vb: "0 0 24 24",
      body: '<path fill="#615ced" d="M12.604 1.34c.393.69.784 1.382 1.174 2.075a.18.18 0 00.157.091h5.552c.174 0 .322.11.446.327l1.454 2.57c.19.337.24.478.024.837-.26.43-.513.864-.76 1.3l-.367.658c-.106.196-.223.28-.04.512l2.652 4.637c.172.301.111.494-.043.77-.437.785-.882 1.564-1.335 2.34-.159.272-.352.375-.68.37-.777-.016-1.552-.01-2.327.016a.099.099 0 00-.081.05 575.097 575.097 0 01-2.705 4.74c-.169.293-.38.363-.725.364-.997.003-2.002.004-3.017.002a.537.537 0 01-.465-.271l-1.335-2.323a.09.09 0 00-.083-.049H4.982c-.285.03-.553-.001-.805-.092l-1.603-2.77a.543.543 0 01-.002-.54l1.207-2.12a.198.198 0 000-.197 550.951 550.951 0 01-1.875-3.272l-.79-1.395c-.16-.31-.173-.496.095-.965.465-.813.927-1.625 1.387-2.436.132-.234.304-.334.584-.335a338.3 338.3 0 012.589-.001.124.124 0 00.107-.063l2.806-4.895a.488.488 0 01.422-.246c.524-.001 1.053 0 1.583-.006L11.704 1c.341-.003.724.032.9.34zm-3.432.403a.06.06 0 00-.052.03L6.254 6.788a.157.157 0 01-.135.078H3.253c-.056 0-.07.025-.041.074l5.81 10.156c.025.042.013.062-.034.063l-2.795.015a.218.218 0 00-.2.116l-1.32 2.31c-.044.078-.021.118.068.118l5.716.008c.046 0 .08.02.104.061l1.403 2.454c.046.081.092.082.139 0l5.006-8.76.783-1.382a.055.055 0 01.096 0l1.424 2.53a.122.122 0 00.107.062l2.763-.02a.04.04 0 00.035-.02.041.041 0 000-.04l-2.9-5.086a.108.108 0 010-.113l.293-.507 1.12-1.977c.024-.041.012-.062-.035-.062H9.2c-.059 0-.073-.026-.043-.077l1.434-2.505a.107.107 0 000-.114L9.225 1.774a.06.06 0 00-.053-.031zm6.29 8.02c.046 0 .058.02.034.06l-.832 1.465-2.613 4.585a.056.056 0 01-.05.029.058.058 0 01-.05-.029L8.498 9.841c-.02-.034-.01-.052.028-.054l.216-.012 6.722-.012z"/>',
    },
    // Moonshot Kimi official K + dot
    kimi: {
      vb: "0 0 512 512",
      body: '<path fill="#18181b" stroke="rgba(255,255,255,0.22)" stroke-width="16" d="M500 118v276c0 58-48 106-106 106H118c-58 0-106-48-106-106V118C12 60 60 12 118 12h276c58 0 106 48 106 106z"/><path d="M342.065 189.759c1.886-2.42 3.541-4.63 5.289-6.77.81-1.007.74-1.771-.046-2.824-7.58-9.965-8.298-21.028-3.935-32.254 3.275-8.448 10.52-12.406 19.373-13.25 5.52-.521 10.936.046 15.959 2.73 6.596 3.53 10.438 8.912 11.688 16.341.995 5.926.81 11.712-.868 17.452-2.974 10.161-10.277 15.427-20.287 16.758-8.31 1.11-16.734 1.25-25.113 1.817-.648.046-1.308 0-2.06 0z" fill="#027aff"/><path d="M321.512 144.254h-50.064l-39.637 90.384h-56.036v-89.99H131v232.868h44.787v-98.103h78.973c13.598 0 26.015-7.927 31.744-20.252v118.355h44.787v-98.103c0-23.342-18.239-42.97-41.523-44.671v-.116h-24.593a45.577 45.577 0 0026.884-24.534l29.453-65.838z" fill="#fff"/>',
    },
    // GitHub Copilot official goggles
    copilot: {
      vb: "0 0 256 208",
      body: '<path fill="currentColor" d="M205.28 31.36c14.096 14.88 20.016 35.2 22.512 63.68c6.626 0 12.805 1.47 16.976 7.152l7.792 10.56A17.55 17.55 0 0 1 256 123.2v28.688c-.008 3.704-1.843 7.315-4.832 9.504C215.885 187.222 172.35 208 128 208c-49.066 0-98.19-28.273-123.168-46.608c-2.989-2.189-4.825-5.8-4.832-9.504V123.2c0-3.776 1.2-7.424 3.424-10.464l7.792-10.544c4.173-5.657 10.38-7.152 16.992-7.152c2.496-28.48 8.4-48.8 22.512-63.68C77.331 3.165 112.567.06 127.552 0H128c14.72 0 50.4 2.88 77.28 31.36m-77.264 47.376c-3.04 0-6.544.176-10.272.544c-1.312 4.896-3.248 9.312-6.08 12.128c-11.2 11.2-24.704 12.928-31.936 12.928c-6.802 0-13.927-1.42-19.744-5.088c-5.502 1.808-10.786 4.415-11.136 10.912c-.586 12.28-.637 24.55-.688 36.824c-.026 6.16-.05 12.322-.144 18.488c.024 3.579 2.182 6.903 5.44 8.384C79.936 185.92 104.976 192 128.016 192c23.008 0 48.048-6.08 74.512-18.144c3.258-1.48 5.415-4.805 5.44-8.384c.317-18.418.062-36.912-.816-55.312h.016c-.342-6.534-5.648-9.098-11.168-10.912c-5.82 3.652-12.927 5.088-19.728 5.088c-7.232 0-20.72-1.728-31.936-12.928c-2.832-2.816-4.768-7.232-6.08-12.128a106 106 0 0 0-10.24-.544m-26.941 43.93c5.748 0 10.408 4.66 10.408 10.409v19.183c0 5.749-4.66 10.409-10.408 10.409s-10.408-4.66-10.408-10.409v-19.183c0-5.748 4.66-10.408 10.408-10.408m53.333 0c5.749 0 10.409 4.66 10.409 10.409v19.183c0 5.749-4.66 10.409-10.409 10.409c-5.748 0-10.408-4.66-10.408-10.409v-19.183c0-5.743 4.66-10.409 10.408-10.409Z"/>',
    },
    // OpenCode official nested block mark
    opencode: {
      vb: "0 0 24 24",
      body: '<rect x="1" y="1" width="22" height="22" rx="4" fill="#211e1e" stroke="rgba(255,255,255,0.18)" stroke-width="1"/><path fill="#cfcecd" d="M6 9.5h12V18H6z"/><path fill="#211e1e" d="M8.5 11.5h7v4h-7z"/><path fill="#211e1e" d="M6 4.5h12V9.5H6z"/>',
    },
    // Cline official robot face
    cline: {
      vb: "0 0 24 24",
      body: '<path fill="currentColor" d="m23.365 13.556-1.442-2.895V8.994c0-2.764-2.218-5.002-4.954-5.002h-2.464c.178-.367.276-.779.276-1.213A2.77 2.77 0 0 0 12.018 0a2.77 2.77 0 0 0-2.763 2.779c0 .434.098.846.276 1.213H7.067c-2.736 0-4.954 2.238-4.954 5.002v1.667L.64 13.549c-.149.29-.149.636 0 .927l1.472 2.855v1.667C2.113 21.762 4.33 24 7.067 24h9.902c2.736 0 4.954-2.238 4.954-5.002V17.33l1.44-2.865c.143-.286.143-.622.002-.91m-12.854 2.36a2.27 2.27 0 0 1-2.261 2.273 2.27 2.27 0 0 1-2.261-2.273v-4.042A2.27 2.27 0 0 1 8.249 9.6a2.267 2.267 0 0 1 2.262 2.274zm7.285 0a2.27 2.27 0 0 1-2.26 2.273 2.27 2.27 0 0 1-2.262-2.273v-4.042A2.267 2.267 0 0 1 15.535 9.6a2.267 2.267 0 0 1 2.261 2.274z"/>',
    },
    // Minimal monochrome geometric π mark (Pi Coding Agent)
    pi: {
      vb: "0 0 24 24",
      body: '<path fill="currentColor" d="M4.2 6.8h15.6v2.2h-2.9v8.1c0 .8.3 1.2 1 1.2.4 0 .8-.1 1.1-.3l.4 1.9c-.6.4-1.4.6-2.3.6-1.9 0-2.9-1.1-2.9-3.1V9h-4.1v4.4c0 3.1-.7 5.5-2.1 7.1l-2-1.3c1.1-1.3 1.7-3.3 1.7-5.8V9H4.2V6.8Z"/>',
    },
    // Minimal monochrome Oh-My-Pi emblem
    omp: {
      vb: "0 0 24 24",
      body: '<circle cx="12" cy="12" r="8.2" fill="none" stroke="currentColor" stroke-width="2"/><path fill="currentColor" d="M8.1 9h7.8v1.6h-1.4v4.7c0 .5.2.7.6.7h.5v1.4h-1c-1.2 0-1.8-.6-1.8-1.8v-5H11v2.6c0 1.8-.4 3.2-1.2 4.1l-1.3-.8c.7-.8 1-1.9 1-3.3V10.6H8.1V9Z"/>',
    },
    // Official Google Antigravity arch (LobeHub raw antigravity-color.svg)
    agy: {
      vb: "0 0 24 24",
      body: '<mask height="23" id="az-agy-0-__ID__" maskUnits="userSpaceOnUse" width="24" x="0" y="1"><path d="M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z" fill="#fff"/></mask><g mask="url(#az-agy-0-__ID__)"><g filter="url(#az-agy-1-__ID__)"><path d="M-1.018-3.992c-.408 3.591 2.686 6.89 6.91 7.37 4.225.48 7.98-2.043 8.387-5.633.408-3.59-2.686-6.89-6.91-7.37-4.225-.479-7.98 2.043-8.387 5.633z" fill="#FFE432"/></g><g filter="url(#az-agy-2-__ID__)"><path d="M15.269 7.747c1.058 4.557 5.691 7.374 10.348 6.293 4.657-1.082 7.575-5.653 6.516-10.21-1.058-4.556-5.691-7.374-10.348-6.292-4.657 1.082-7.575 5.653-6.516 10.21z" fill="#FC413D"/></g><g filter="url(#az-agy-3-__ID__)"><path d="M-12.443 10.804c1.338 4.703 7.36 7.11 13.453 5.378 6.092-1.733 9.947-6.95 8.61-11.652C8.282-.173 2.26-2.58-3.833-.848-9.925.884-13.78 6.1-12.443 10.804z" fill="#00B95C"/></g><g filter="url(#az-agy-5-__ID__)"><path d="M-7.608 14.703c3.352 3.424 9.126 3.208 12.896-.483 3.77-3.69 4.108-9.459.756-12.883C2.69-2.087-3.083-1.871-6.853 1.82c-3.77 3.69-4.108 9.458-.755 12.883z" fill="#00B95C"/></g><g filter="url(#az-agy-6-__ID__)"><path d="M9.932 27.617c1.04 4.482 5.384 7.303 9.7 6.3 4.316-1.002 6.971-5.448 5.93-9.93-1.04-4.483-5.384-7.304-9.7-6.301-4.316 1.002-6.971 5.448-5.93 9.93z" fill="#3186FF"/></g><g filter="url(#az-agy-7-__ID__)"><path d="M2.572-8.185C.392-3.329 2.778 2.472 7.9 4.771c5.122 2.3 11.042.227 13.222-4.63 2.18-4.855-.205-10.656-5.327-12.955-5.122-2.3-11.042-.227-13.222 4.63z" fill="#FBBC04"/></g><g filter="url(#az-agy-8-__ID__)"><path d="M-3.267 38.686c-5.277-2.072 3.742-19.117 5.984-24.83 2.243-5.712 8.34-8.664 13.616-6.592 5.278 2.071 11.533 13.482 9.29 19.195-2.242 5.713-23.613 14.298-28.89 12.227z" fill="#3186FF"/></g><g filter="url(#az-agy-9-__ID__)"><path d="M28.71 17.471c-1.413 1.649-5.1.808-8.236-1.878-3.135-2.687-4.531-6.201-3.118-7.85 1.412-1.649 5.1-.808 8.235 1.878s4.532 6.2 3.119 7.85z" fill="#749BFF"/></g><g filter="url(#az-agy-10-__ID__)"><path d="M18.163 9.077c5.81 3.93 12.502 4.19 14.946.577 2.443-3.612-.287-9.727-6.098-13.658-5.81-3.931-12.502-4.19-14.946-.577-2.443 3.612.287 9.727 6.098 13.658z" fill="#FC413D"/></g><g filter="url(#az-agy-11-__ID__)"><path d="M-.915 2.684c-1.44 3.473-.97 6.967 1.05 7.804 2.02.837 4.824-1.3 6.264-4.772 1.44-3.473.97-6.967-1.05-7.804-2.02-.837-4.824 1.3-6.264 4.772z" fill="#FFEE48"/></g></g><defs><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="17.587" id="az-agy-1-__ID__" width="19.838" x="-3.288" y="-11.917"><feGaussianBlur stdDeviation="1.117"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="38.565" id="az-agy-2-__ID__" width="38.9" x="4.251" y="-13.493"><feGaussianBlur stdDeviation="5.4"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="36.517" id="az-agy-3-__ID__" width="40.955" x="-21.889" y="-10.592"><feGaussianBlur stdDeviation="4.591"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="36.595" id="az-agy-5-__ID__" width="36.632" x="-19.099" y="-10.278"><feGaussianBlur stdDeviation="4.591"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="34.087" id="az-agy-6-__ID__" width="33.533" x=".981" y="8.758"><feGaussianBlur stdDeviation="4.363"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="35.276" id="az-agy-7-__ID__" width="35.978" x="-6.143" y="-21.659"><feGaussianBlur stdDeviation="3.954"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="46.523" id="az-agy-8-__ID__" width="45.114" x="-11.96" y="-.46"><feGaussianBlur stdDeviation="3.531"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="24.054" id="az-agy-9-__ID__" width="25.094" x="10.485" y=".58"><feGaussianBlur stdDeviation="3.159"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="30.007" id="az-agy-10-__ID__" width="33.508" x="5.833" y="-12.467"><feGaussianBlur stdDeviation="2.669"/></filter><filter color-interpolation-filters="sRGB" filterUnits="userSpaceOnUse" height="26.151" id="az-agy-11-__ID__" width="22.194" x="-8.355" y="-8.876"><feGaussianBlur stdDeviation="3.303"/></filter></defs>',
    },
    // Z.ai / ZCode minimal Z glyph
    zcode: {
      vb: "0 0 24 24",
      body: '<path fill="currentColor" d="M5.5 5.5h13v2.7L9.3 15.8h9.2v2.7h-13v-2.7l9.2-7.6H5.5V5.5Z"/>',
    },
  };

  function makeSvgMarkup(spec, size, suffix = "m") {
    const body = spec.body.split("__ID__").join(suffix);
    return (
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${spec.vb}" width="${size}" height="${size}" ` +
      `style="width:${size}px;height:${size}px;display:block;flex-shrink:0;" aria-hidden="true">${body}</svg>`
    );
  }

  const BRAND_COLORS = {
    workbuddy: "#0d9488",
    minimax: "#e73562",
    droid: "#059669",
    amp: "#ea580c",
    commandcode: "#475569",
    aider: "#16a34a",
    ollama: "#334155",
    llm: "#64748b",
    goose: "#0284c7",
    custom: "#cc2936",
  };

  function applyIconNode(el, id, customTemplate, size, suffix = "m") {
    if (!el) return;
    el.style.width = `${size}px`;
    el.style.height = `${size}px`;
    const spec = CLI_ICON_INNER[id];
    if (spec) {
      el.style.background = "transparent";
      el.style.color = "";
      el.innerHTML = makeSvgMarkup(spec, size, suffix);
      return;
    }
    const letter = id === "custom" ? getCustomInitial(customTemplate) : String(id).charAt(0).toUpperCase();
    el.textContent = letter;
    el.style.background = BRAND_COLORS[id] || "#cc2936";
    el.style.color = "#ffffff";
  }

  function renderCliIcon(backend, customTemplate = "") {
    const id = backend || "claude";
    const preset = state.presets[id];
    const nameEl = $("az-cli-name");
    if (nameEl) {
      nameEl.textContent =
        id === "custom"
          ? String(customTemplate || "").trim().split(/\s+/)[0]?.split(/[\\/]/).pop() || "自定义 CLI"
          : (preset && preset.label) || id;
    }
    applyIconNode($("az-cli-icon"), id, customTemplate, 18, "hdr");
    applyIconNode($("az-center-icon"), id, customTemplate, 48, "ctr");
  }

  function triggerPaperPrompt(pp) {
    if (!pp) return;
    if (pp.id === "summary") {
      state.forceScrollBottomOnce = true;
      state.bridge?.summarize();
      return;
    }
    sendPrompt(pp.prompt, {
      titleHint: pp.label,
      displayLabel: pp.label,
      isBuiltinPrompt: true,
      quickId: pp.id,
    });
  }

  function renderCenterPresets() {
    const box = $("az-center-presets");
    if (!box) return;
    box.textContent = "";

    if (state.isVirtualScope) {
      const revBtn = document.createElement("button");
      revBtn.type = "button";
      revBtn.className = "az-preset-btn";
      revBtn.textContent = state.literatureReviewLabel || "综述";
      revBtn.addEventListener("click", () => {
        state.forceScrollBottomOnce = true;
        state.bridge?.literatureReview?.();
      });
      box.appendChild(revBtn);
      return;
    }

    const list = Array.isArray(state.paperPrompts) && state.paperPrompts.length
      ? state.paperPrompts
      : [{ id: "summary", label: "导读", prompt: "" }];
    for (const pp of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "az-preset-btn";
      b.textContent = pp.label;
      b.addEventListener("click", () => triggerPaperPrompt(pp));
      box.appendChild(b);
    }
  }

  const $ = (id) => document.getElementById(id);

  function toast(msg) {
    const el = $("az-toast");
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function applyTheme(theme) {
    const valid = theme === "dark" || theme === "black" ? "black" : "light";
    document.documentElement.setAttribute("data-theme", valid);
  }

  const VALID_FONTS = ["serif", "sans", "song", "kai", "hei", "fangsong", "georgia", "mono"];

  function applyFont(font) {
    const valid = VALID_FONTS.includes(font) ? font : "serif";
    document.documentElement.setAttribute("data-font", valid);
  }

  function applyTypography(fontSize, lineHeight) {
    if (fontSize !== undefined && fontSize !== null) {
      const sz = Math.max(10, Math.min(38, (Number(fontSize) || 24) - 4));
      document.documentElement.style.setProperty("--font-size", `${sz}px`);
    }
    if (lineHeight !== undefined && lineHeight !== null) {
      const lh = Math.max(1.1, Math.min(3.2, Number(lineHeight) || 1.72));
      document.documentElement.style.setProperty("--line-height", String(lh));
    }
  }

  function seedItemTitleCache(citeIndex) {
    const items = citeIndex && citeIndex.items;
    if (!items || typeof items !== "object") return;
    for (const [k, info] of Object.entries(items)) {
      const title = info && typeof info === "object" ? info.title : info;
      if (k && title && typeof title === "string") {
        state.itemTitleCache[String(k).toUpperCase()] = title;
      }
    }
  }

  function getCiteIndexWithTitles() {
    const keys = Object.keys(state.itemTitleCache || {});
    if (!keys.length) {
      return state.isVirtualScope
        ? Object.assign({}, state.citeIndex || {}, { isVirtualScope: true, blocks: {} })
        : state.citeIndex;
    }
    const base = state.citeIndex || { blocks: {}, pageToBlock: {}, order: [], totalPages: 0 };
    const items = Object.assign({}, base.items || {});
    for (const k of keys) {
      if (state.itemTitleCache[k]) items[k] = { title: state.itemTitleCache[k] };
    }
    const merged = Object.assign({}, base, { items });
    if (state.isVirtualScope) {
      merged.isVirtualScope = true;
      merged.blocks = {};
    }
    return merged;
  }

  const _titleFetchInFlight = new Set();

  function renderMd(text) {
    if (state.md && typeof state.md.renderMarkdown === "function") {
      return state.md.renderMarkdown(text || "", {
        citeIndex: getCiteIndexWithTitles(),
        citeMode: "sup",
        allowBlockCites: !state.isVirtualScope,
      });
    }
    return String(text || "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  }

  function bindCiteRefs(root) {
    const missingItemKeys = [];
    root.querySelectorAll(".az-cite-ref").forEach((link) => {
      const itemKey = String(link.dataset.itemKey || "").toUpperCase();
      if (itemKey) {
        if (state.itemTitleCache[itemKey]) {
          link.title = `打开引用文献 PDF：${state.itemTitleCache[itemKey]}`;
        } else if (!_titleFetchInFlight.has(itemKey) && !missingItemKeys.includes(itemKey)) {
          missingItemKeys.push(itemKey);
        }
      }
      if (link.dataset.bound) return;
      link.dataset.bound = "1";
      link.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        const k = link.dataset.itemKey || "";
        if (k && state.bridge && typeof state.bridge.jumpToItem === "function") {
          state.bridge.jumpToItem(k);
          return;
        }
        const blockId = link.dataset.blockId || "";
        const page = parseInt(link.dataset.page || "0", 10) || null;
        const quote = link.dataset.quote || "";
        if (state.bridge && typeof state.bridge.jumpToBlock === "function") {
          state.bridge.jumpToBlock(blockId, page, quote);
        } else if (page && state.bridge && typeof state.bridge.jumpToPDF === "function") {
          state.bridge.jumpToPDF(page);
        }
      });
    });
    if (missingItemKeys.length && state.bridge && typeof state.bridge.resolveItemTitles === "function") {
      for (const k of missingItemKeys) _titleFetchInFlight.add(k);
      state.bridge
        .resolveItemTitles(missingItemKeys)
        .then((map) => {
          if (!map || typeof map !== "object") return;
          for (const [rawK, title] of Object.entries(map)) {
            const k = String(rawK || "").toUpperCase();
            if (!title || typeof title !== "string") continue;
            state.itemTitleCache[k] = title;
            if (state.citeIndex) {
              if (!state.citeIndex.items) state.citeIndex.items = {};
              state.citeIndex.items[k] = { title };
            }
            document.querySelectorAll(`.az-cite-ref.az-cite-item[data-item-key="${k}"]`).forEach((el) => {
              el.title = `打开引用文献 PDF：${title}`;
            });
          }
        })
        .catch(() => {})
        .finally(() => {
          for (const k of missingItemKeys) _titleFetchInFlight.delete(k);
        });
    }
    root.querySelectorAll(".cc-page-ref").forEach((btn) => {
      if (btn.dataset.bound) return;
      btn.dataset.bound = "1";
      btn.addEventListener("click", () => {
        const p = parseInt(btn.dataset.page, 10);
        if (p > 0 && state.bridge) {
          if (typeof state.bridge.jumpToBlock === "function") state.bridge.jumpToBlock("", p);
          else state.bridge.jumpToPDF(p);
        }
      });
    });
  }

  function detectBuiltinPromptLabel(m) {
    if (!m) return "";
    if (m.displayLabel) return String(m.displayLabel);
    const txt = String(m.text || "").trim();
    if (!txt) return "";
    if (/^(?:请基于所附论文元信息与正文|請基於所附論文元資訊與正文|Based on the attached paper metadata|添付された論文メタデータと本文に基づき)/.test(txt)) return "导读";
    for (const pp of state.paperPrompts || []) {
      if (pp && pp.prompt && txt === String(pp.prompt).trim()) return pp.label || "快捷指令";
    }
    for (const qp of state.quickPrompts || []) {
      if (qp && qp.prompt && txt === String(qp.prompt).trim()) return qp.label || "快捷指令";
    }
    const legacyPrefixes = [
      ["请紧扣用户选中的这段原话本身做清晰、准确的解释", "解释"],
      ["请紧扣用户选中的这段原话本身，先用一句话大白话", "通俗"],
      ["请只将用户选中的这段原话精准翻译为", "精翻"],
      ["请紧扣用户选中的这段原话本身做批判性审视", "追问"],
      ["请紧扣所选内容涉及的方法或证据线索", "方法"],
      ["请围绕这一段做结构化解析", "解释"],
      ["请先用一句话大白话说明这段话在说什么", "通俗"],
      ["请紧扣所选内容，先用一句话大白话", "通俗"],
      ["请将这一段精准翻译为克制流畅的学术级简体中文", "精翻"],
      ["请将所选内容精准翻译为克制流畅的学术级简体中文", "精翻"],
      ["请以匿名审稿人视角审视这一段", "追问"],
      ["请紧扣所选内容，以匿名审稿人视角审视", "追问"],
      ["请按论文的实际研究取向拆解方法与证据", "方法"],
      ["请按所选内容及论文的实际研究取向拆解方法与证据", "方法"],
      ["Explain the user's exact selected text clearly", "Explain"],
      ["Explain the user's exact selected text in plain", "Plain"],
      ["Translate ONLY the user's exact selected text", "Translate"],
      ["Critically review the user's exact selected text", "Critique"],
      ["Break down the method and evidence in or directly tied to the selected text", "Method"],
      ["選択されたテキスト自体に焦点を絞って", "解説"],
      ["ユーザーが選択したテキスト自体に焦点を絞って平易な日本語", "平易解説"],
      ["ユーザーが選択したテキストのみを自然で厳密な学術的日本語", "精訳"],
      ["ユーザーが選択したテキスト自体を査読者の視点", "批判的検討"],
      ["請緊扣使用者選中的這段原話本身做清晰、準確的解釋", "解釋"],
      ["請緊扣使用者選中的這段原話本身，先用一句大白話", "通俗"],
      ["請只將使用者選中的這段原話精準翻譯為", "精譯"],
      ["請緊扣使用者選中的這段原話本身做批判性審視", "追問"],
      ["請緊扣所選內容涉及的方法或證據線索", "方法"],
      ["请解释这段选中内容的含义", "AZ 解释"],
      ["请将这段学术文字精准翻译为", "AZ 翻译"],
      ["请解释选中片段的含义", "选中解释"],
      ["请精准翻译为", "选中精翻"],
    ];
    for (const [pref, lbl] of legacyPrefixes) {
      if (txt.startsWith(pref)) return lbl;
    }
    return "";
  }

  function getScrollKey(itemKey = state.itemKey, sessionId = state.activeSessionId) {
    return itemKey ? `${itemKey}::${sessionId || "default"}` : "";
  }

  function isNearBottom(el, threshold = 48) {
    if (!el) return true;
    return el.scrollHeight - el.scrollTop - el.clientHeight <= threshold;
  }

  function saveCurrentScrollPosition(keyOverride) {
    const stream = $("az-stream");
    const key = keyOverride !== undefined ? keyOverride : getScrollKey();
    if (!stream || !key || stream.clientHeight <= 0 || state.restoringScroll) return;
    state.scrollPositions[key] = {
      top: stream.scrollTop,
      atBottom: isNearBottom(stream),
    };
  }

  function cancelPendingScrollRestore() {
    if (state.scrollRestoreRaf) {
      try {
        cancelAnimationFrame(state.scrollRestoreRaf);
      } catch (e) {}
      state.scrollRestoreRaf = 0;
    }
    state.restoringScroll = false;
  }

  function applyScrollTop(stream, targetTop, { toBottom = false } = {}) {
    if (!stream) return;
    cancelPendingScrollRestore();
    state.restoringScroll = true;
    stream.scrollTop = toBottom ? stream.scrollHeight : Math.max(0, targetTop);
    const apply = () => {
      state.scrollRestoreRaf = 0;
      stream.scrollTop = toBottom ? stream.scrollHeight : Math.max(0, targetTop);
      state.restoringScroll = false;
      saveCurrentScrollPosition();
    };
    if (typeof requestAnimationFrame === "function") {
      state.scrollRestoreRaf = requestAnimationFrame(apply);
    } else {
      apply();
    }
  }

  function renderMessages(scrollOpts = {}) {
    const center = $("az-center-empty");
    const chips = $("az-chips");
    const box = $("az-msgs");
    const stream = $("az-stream");
    const prevTop =
      scrollOpts.prevScrollTop !== undefined ? scrollOpts.prevScrollTop : stream ? stream.scrollTop : 0;
    const wasNearBottom =
      scrollOpts.wasNearBottom !== undefined ? Boolean(scrollOpts.wasNearBottom) : isNearBottom(stream);
    const contextChanged = Boolean(scrollOpts.contextChanged);
    const prevCount = contextChanged ? 0 : state.lastRenderedMsgCount;
    const hasMsgs = Array.isArray(state.messages) && state.messages.length > 0;
    if (center) center.hidden = hasMsgs;
    if (chips) chips.hidden = !hasMsgs || state.isVirtualScope;
    box.textContent = "";
    if (!hasMsgs) {
      state.lastRenderedMsgCount = 0;
      renderTurnNav([]);
      return;
    }

    let lastUserMsg = null;
    let turnIdx = 0;
    const turns = [];
    for (const m of state.messages) {
      if (m.role === "user") {
        lastUserMsg = m;
        const myTurnIdx = turnIdx++;
        const el = document.createElement("div");
        el.className = "az-msg-user";
        el.dataset.turnIdx = String(myTurnIdx);
        let singleQuote = "";
        if (m.quote) {
          singleQuote = String(m.quote).replace(/\s+/g, " ").trim();
          const q = document.createElement("div");
          q.className = "az-msg-quote";
          const qText = document.createElement("span");
          qText.className = "az-msg-quote-text";
          qText.textContent = singleQuote;
          qText.title = singleQuote.slice(0, 300);
          q.appendChild(qText);
          if (m.blockId || m.page || singleQuote) {
            const a = document.createElement("a");
            a.className = "az-cite-ref az-msg-quote-link";
            a.href = m.blockId ? `#blk-${m.blockId}` : m.page ? `#page-${m.page}` : "#quote";
            if (m.blockId) a.dataset.blockId = String(m.blockId);
            if (m.page) a.dataset.page = String(m.page);
            a.dataset.quote = singleQuote;
            a.title = "点击跳转并高亮原文（5 秒）";
            a.textContent = "原文";
            q.appendChild(a);
          }
          el.appendChild(q);
        }
        const builtinLabel = detectBuiltinPromptLabel(m);
        const visibleText =
          builtinLabel && (m.isBuiltinPrompt || builtinLabel !== (m.text || "").trim())
            ? builtinLabel
            : m.text || "";
        const t = document.createElement("div");
        t.textContent = visibleText;
        el.appendChild(t);
        box.appendChild(el);
        const navLabel =
          builtinLabel && singleQuote
            ? `${builtinLabel} · ${singleQuote}`
            : String(visibleText || singleQuote || `第 ${myTurnIdx + 1} 轮`).replace(/\s+/g, " ").trim();
        turns.push({ idx: myTurnIdx, label: navLabel });
      } else {
        const el = document.createElement("div");
        el.className = "az-msg-asst";

        const meta = document.createElement("div");
        meta.className = "az-msg-meta";
        const lbl = document.createElement("span");
        lbl.textContent = m.backend || state.backend;
        meta.appendChild(lbl);
        if (m.text && !m.streaming) {
          const acts = document.createElement("div");
          acts.className = "az-msg-meta-acts";
          const copyBtn = document.createElement("button");
          copyBtn.type = "button";
          copyBtn.className = "az-micro-btn";
          copyBtn.textContent = "复制";
          copyBtn.addEventListener("click", () => {
            const outText =
              state.md && typeof state.md.formatCitationsAsText === "function"
                ? state.md.formatCitationsAsText(m.text, state.citeIndex).text
                : m.text;
            navigator.clipboard?.writeText(outText).then(() => toast("已复制"));
          });
          const ctxQuote = m.quote || (lastUserMsg && lastUserMsg.quote) || "";
          const ctxBlockId = m.blockId || (lastUserMsg && lastUserMsg.blockId) || "";
          const ctxPage = m.page || (lastUserMsg && lastUserMsg.page) || 0;
          const ctxIsTr = Boolean(m.isTranslation || (lastUserMsg && lastUserMsg.isTranslation));
          const isFineTr = Boolean(m.isFineTranslate || (lastUserMsg && lastUserMsg.isFineTranslate));

          if (isFineTr && !state.isVirtualScope && state.bridge && typeof state.bridge.replaceBlockTranslation === "function") {
            acts.classList.add("az-acts-visible");
            const replaceBtn = document.createElement("button");
            replaceBtn.type = "button";
            replaceBtn.className = "az-micro-btn az-micro-btn-replace";
            replaceBtn.textContent = "替换译文";
            replaceBtn.title = "用本次精翻定稿替换左侧双语页对应译文";
            replaceBtn.addEventListener("click", async () => {
              replaceBtn.disabled = true;
              replaceBtn.textContent = "替换中…";
              try {
                const res = await state.bridge.replaceBlockTranslation({
                  text: m.text,
                  quote: ctxQuote,
                  blockId: ctxBlockId,
                  page: ctxPage,
                });
                replaceBtn.textContent = "已替换";
                replaceBtn.disabled = false;
                toast(res && res.mode === "span" ? "已替换对应句译文" : "已替换该段译文");
              } catch (e) {
                replaceBtn.disabled = false;
                replaceBtn.textContent = "替换译文";
                toast(`替换失败：${(e && e.message) || "请重试"}`);
              }
            });
            acts.appendChild(replaceBtn);
          }

          const saveBtn = document.createElement("button");
          saveBtn.type = "button";
          saveBtn.className = "az-micro-btn";
          saveBtn.textContent = "存笔记";
          saveBtn.addEventListener("click", async () => {
            if (state.bridge && typeof state.bridge.attachToPDF === "function") {
              saveBtn.disabled = true;
              saveBtn.textContent = "保存中…";
              try {
                const res = await state.bridge.attachToPDF({
                  text: m.text,
                  quote: ctxQuote,
                  blockId: ctxBlockId,
                  page: ctxPage,
                  isTranslation: ctxIsTr,
                });
                saveBtn.textContent = "已存笔记";
                toast(res ? `已存至阅读页并挂回 PDF 第 ${res.page} 页` : "已存至阅读页并挂回 PDF");
              } catch (e) {
                saveBtn.disabled = false;
                saveBtn.textContent = "存笔记";
                toast(`保存失败：${(e && e.message) || "请重试"}`);
              }
              return;
            }
            try {
              await state.bridge.saveNote(m);
              saveBtn.textContent = "已存";
              saveBtn.disabled = true;
              toast("已存为 Zotero 子笔记");
            } catch (e) {
              toast("保存失败");
            }
          });
          const childBtn = document.createElement("button");
          childBtn.type = "button";
          childBtn.className = "az-micro-btn";
          childBtn.textContent = "子笔记";
          childBtn.addEventListener("click", async () => {
            try {
              await state.bridge.saveNote(m);
              childBtn.textContent = "已存";
              childBtn.disabled = true;
              toast("已存为 Zotero 子笔记");
            } catch (e) {
              toast("保存失败");
            }
          });
          acts.appendChild(copyBtn);
          acts.appendChild(saveBtn);
          acts.appendChild(childBtn);
          meta.appendChild(acts);
        }
        el.appendChild(meta);

        const body = document.createElement("div");
        body.className = "az-md";
        if (m.text) {
          body.innerHTML = renderMd(m.text);
        } else if (m.streaming) {
          const th = document.createElement("span");
          th.className = "az-thinking";
          const dot = document.createElement("span");
          dot.className = "az-dot";
          th.appendChild(dot);
          th.appendChild(document.createTextNode(m.statusText || "正在思考…"));
          body.appendChild(th);
        }
        if (m.error) {
          const er = document.createElement("div");
          er.className = "az-err";
          er.textContent = m.error;
          body.appendChild(er);
        }
        el.appendChild(body);
        box.appendChild(el);
      }
    }

    bindCiteRefs(box);
    renderTurnNav(turns);
    state.lastRenderedMsgCount = state.messages.length;
    const lastMsg = state.messages[state.messages.length - 1];
    const isStreaming = Boolean(state.streaming || (lastMsg && lastMsg.streaming));
    const forceBottom = Boolean(state.forceScrollBottomOnce);
    state.forceScrollBottomOnce = false;
    const newMsgAdded = !contextChanged && state.messages.length > prevCount;

    if (forceBottom) {
      applyScrollTop(stream, 0, { toBottom: true });
    } else if (contextChanged) {
      const saved = state.scrollPositions[getScrollKey()];
      if (saved) {
        applyScrollTop(stream, saved.top, { toBottom: Boolean(saved.atBottom) });
      } else if (isStreaming) {
        applyScrollTop(stream, 0, { toBottom: true });
      } else if (state.messages.length <= 2) {
        applyScrollTop(stream, 0, { toBottom: false });
      } else {
        applyScrollTop(stream, 0, { toBottom: true });
      }
    } else if (newMsgAdded && (isStreaming || (lastMsg && lastMsg.role === "user"))) {
      applyScrollTop(stream, 0, { toBottom: true });
    } else if (isStreaming && wasNearBottom) {
      applyScrollTop(stream, 0, { toBottom: true });
    } else {
      applyScrollTop(stream, prevTop, { toBottom: false });
    }
    updateActiveTurnFromScroll();
  }

  function syncTurnNavActive(idx) {
    state.activeTurnIdx = idx;
    const pill = $("az-turn-pill");
    if (pill) {
      const ticks = pill.querySelectorAll(".az-turn-tick");
      let bestTick = null;
      let bestDiff = Infinity;
      ticks.forEach((tk) => {
        const tIdx = parseInt(tk.dataset.turnIdx || "-1", 10);
        const diff = Math.abs(tIdx - idx);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestTick = tk;
        }
      });
      ticks.forEach((tk) => tk.classList.toggle("active", tk === bestTick));
    }
    const pop = $("az-turn-popover");
    if (pop) {
      pop.querySelectorAll(".az-turn-item").forEach((btn) => {
        const tIdx = parseInt(btn.dataset.turnIdx || "-1", 10);
        btn.classList.toggle("active", tIdx === idx);
      });
    }
  }

  function updateActiveTurnFromScroll() {
    const stream = $("az-stream");
    const nav = $("az-turn-nav");
    if (!stream || !nav || nav.hidden) return;
    const nodes = stream.querySelectorAll(".az-msg-user[data-turn-idx]");
    if (!nodes.length) return;
    if (isNearBottom(stream, 24)) {
      const lastIdx = parseInt(nodes[nodes.length - 1].dataset.turnIdx || "0", 10);
      syncTurnNavActive(lastIdx);
      return;
    }
    const threshold = stream.scrollTop + 48;
    let activeIdx = parseInt(nodes[0].dataset.turnIdx || "0", 10);
    for (const node of nodes) {
      if (node.offsetTop <= threshold) {
        activeIdx = parseInt(node.dataset.turnIdx || "0", 10);
      } else {
        break;
      }
    }
    syncTurnNavActive(activeIdx);
  }

  function jumpToTurn(turnIdx) {
    const stream = $("az-stream");
    if (!stream) return;
    cancelPendingScrollRestore();
    const targetEl = stream.querySelector(`.az-msg-user[data-turn-idx="${turnIdx}"]`);
    if (!targetEl) return;
    const targetTop = Math.max(0, targetEl.offsetTop - 12);
    if (typeof stream.scrollTo === "function") {
      stream.scrollTo({ top: targetTop, behavior: "smooth" });
    } else {
      stream.scrollTop = targetTop;
    }
    syncTurnNavActive(turnIdx);
    targetEl.classList.remove("az-turn-flash");
    void targetEl.offsetWidth;
    targetEl.classList.add("az-turn-flash");
    setTimeout(() => {
      try {
        targetEl.classList.remove("az-turn-flash");
      } catch (e) {}
    }, 900);
  }

  function renderTurnNav(turns) {
    const nav = $("az-turn-nav");
    const pill = $("az-turn-pill");
    const pop = $("az-turn-popover");
    if (!nav || !pill || !pop) return;
    if (!Array.isArray(turns) || turns.length < 2) {
      nav.hidden = true;
      pill.textContent = "";
      pop.textContent = "";
      return;
    }
    nav.hidden = false;
    pill.textContent = "";
    pop.textContent = "";

    const maxTicks = 16;
    const tickIndices = [];
    if (turns.length <= maxTicks) {
      for (const t of turns) tickIndices.push(t.idx);
    } else {
      for (let i = 0; i < maxTicks; i++) {
        const pos = Math.round((i * (turns.length - 1)) / (maxTicks - 1));
        tickIndices.push(turns[pos].idx);
      }
    }
    for (const idx of tickIndices) {
      const tk = document.createElement("span");
      tk.className = "az-turn-tick";
      tk.dataset.turnIdx = String(idx);
      pill.appendChild(tk);
    }

    for (const t of turns) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "az-turn-item";
      btn.setAttribute("role", "listitem");
      btn.dataset.turnIdx = String(t.idx);
      btn.textContent = t.label;
      btn.title = t.label;
      btn.addEventListener("click", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        jumpToTurn(t.idx);
      });
      pop.appendChild(btn);
    }
    updateActiveTurnFromScroll();
  }

  function updateStreamingUI(flag, status) {
    state.streaming = Boolean(flag);
    $("btn-stop").hidden = !state.streaming;
    $("btn-send").disabled = state.streaming;
    const txt = status || (state.streaming ? "输出中…" : "已就绪");
    const el = $("az-status");
    if (el) {
      el.textContent = txt;
      const quiet = !state.streaming && (txt === "已就绪" || txt === "已清空" || !txt);
      el.hidden = quiet;
    }
  }

  function openRenameModal(session) {
    const modal = $("az-rename-modal");
    const inp = $("az-rename-input");
    const aiBtn = $("az-rename-ai");
    if (!modal || !inp || !session) return;
    state.renameTargetId = session.id;
    inp.value = session.title || "";
    if (aiBtn) {
      aiBtn.disabled = state.renamingByAi || (session.msgCount || 0) === 0;
      aiBtn.textContent = state.renamingByAi ? "命名中…" : "Agent 命名";
      aiBtn.title = (session.msgCount || 0) === 0
        ? "当前对话暂无内容，先提问后再由 Agent 命名"
        : "由当前 Agent 根据对话内容拟定标题";
    }
    modal.hidden = false;
    setTimeout(() => {
      inp.focus();
      inp.select();
    }, 20);
  }

  function closeRenameModal() {
    const modal = $("az-rename-modal");
    if (modal) modal.hidden = true;
    state.renameTargetId = "";
  }

  function renderTabs() {
    const bar = $("az-tabs");
    if (!bar) return;
    bar.textContent = "";
    const list = Array.isArray(state.sessions) ? state.sessions : [];
    for (const s of list) {
      const tab = document.createElement("div");
      tab.className = "az-tab" + (s.id === state.activeSessionId ? " active" : "");
      tab.title = `${s.title || "对话 1"}（双击或点 ✎ 重命名）`;
      tab.addEventListener("click", () => {
        if (s.id !== state.activeSessionId) state.bridge?.switchSession?.(s.id);
      });
      tab.addEventListener("dblclick", (ev) => {
        ev.stopPropagation();
        openRenameModal(s);
      });
      tab.addEventListener("contextmenu", (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        openRenameModal(s);
      });
      if (s.streaming) {
        const dot = document.createElement("span");
        dot.className = "az-tab-dot";
        tab.appendChild(dot);
      }
      const lbl = document.createElement("span");
      lbl.className = "az-tab-label";
      lbl.textContent = s.title || "对话 1";
      tab.appendChild(lbl);
      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "az-tab-edit";
      editBtn.textContent = "✎";
      editBtn.title = "重命名 / Agent 命名";
      editBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        openRenameModal(s);
      });
      tab.appendChild(editBtn);
      if (list.length > 1) {
        const x = document.createElement("button");
        x.type = "button";
        x.className = "az-tab-close";
        x.textContent = "×";
        x.title = "关闭对话页";
        x.addEventListener("click", (ev) => {
          ev.stopPropagation();
          state.bridge?.closeSession?.(s.id);
        });
        tab.appendChild(x);
      }
      bar.appendChild(tab);
    }
  }

  function shortModelLabel(id) {
    const raw = String(id || "").trim();
    if (!raw) return "模型";
    const parts = raw.split("/");
    return parts[parts.length - 1] || raw;
  }

  function normalizeModelEntry(entry) {
    if (entry && typeof entry === "object") {
      const id = String(entry.id || entry.model || "").trim();
      const label = String(entry.label || "").trim();
      return { id, label: label || shortModelLabel(id) };
    }
    const id = String(entry || "").trim();
    return { id, label: shortModelLabel(id) };
  }

  function renderModelSelect() {
    const sel = $("az-model");
    if (!sel) return;
    sel.textContent = "";
    const defOpt = document.createElement("option");
    defOpt.value = "";
    defOpt.textContent = state.modelsLoading ? "加载模型…" : "默认模型";
    sel.appendChild(defOpt);

    const seen = new Set([""]);
    const list = (Array.isArray(state.modelChoices) ? state.modelChoices : [])
      .map(normalizeModelEntry)
      .filter((m) => m.id);
    if (state.model && !list.some((m) => m.id === state.model)) {
      list.unshift(normalizeModelEntry(state.model));
    }
    for (const item of list) {
      if (!item.id || seen.has(item.id)) continue;
      seen.add(item.id);
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.label || shortModelLabel(item.id);
      opt.title = item.id;
      sel.appendChild(opt);
    }

    const customOpt = document.createElement("option");
    customOpt.value = "__custom__";
    customOpt.textContent = "自定义…";
    sel.appendChild(customOpt);

    sel.value = state.model || "";
    sel.title = state.model ? `当前模型：${state.model}` : "切换模型（默认）";
  }

  function modelHasEmbeddedThinking(backend, modelId) {
    const m = String(modelId || "").trim();
    if (!m) return false;
    if (backend === "agy") return /(?:^|[-_])(none|low|medium|high|xhigh|max)$/i.test(m);
    if (backend === "pi" || backend === "omp") return /:(off|minimal|low|medium|high|xhigh|max)$/i.test(m);
    return false;
  }

  function renderThinkingSelect() {
    const sel = $("az-thinking");
    if (!sel) return;
    sel.textContent = "";
    const opts = Array.isArray(state.thinkingOptions) && state.thinkingOptions.length ? state.thinkingOptions : [""];
    if (opts.length <= 1 || modelHasEmbeddedThinking(state.backend, state.model)) {
      sel.hidden = true;
      return;
    }
    sel.hidden = false;
    for (const lv of opts) {
      const opt = document.createElement("option");
      opt.value = lv;
      opt.textContent = THINKING_LABELS[lv] || lv;
      sel.appendChild(opt);
    }
    sel.value = opts.includes(state.thinking) ? state.thinking : "";
    sel.title = `思考深度：${THINKING_LABELS[sel.value] || sel.value || "默认"}`;
  }

  function resetModelsForBackendSwitch() {
    state.modelChoices = [];
    state.model = "";
    state.thinking = "";
    state.thinkingOptions = [""];
    state.modelsLoading = true;
    renderModelSelect();
    renderThinkingSelect();
  }

  async function refreshModelsForBackend(backend) {
    if (!state.bridge || typeof state.bridge.listModels !== "function") {
      state.modelsLoading = false;
      renderModelSelect();
      return;
    }
    const seq = ++state.modelFetchSeq;
    state.modelsLoading = true;
    renderModelSelect();
    try {
      const res = await state.bridge.listModels(backend);
      if (seq !== state.modelFetchSeq || state.backend !== backend) return;
      state.modelsLoading = false;
      if (res) {
        state.modelChoices = Array.isArray(res.models) ? res.models : [];
        state.thinkingOptions = Array.isArray(res.thinkingOptions) && res.thinkingOptions.length
          ? res.thinkingOptions
          : [""];
        state.model = res.selectedModel || "";
        state.thinking = res.selectedThinking || "";
      }
      renderModelSelect();
      renderThinkingSelect();
    } catch (e) {
      if (seq !== state.modelFetchSeq || state.backend !== backend) return;
      state.modelsLoading = false;
      renderModelSelect();
      renderThinkingSelect();
    }
  }

  function renderPendingQuote() {
    const box = $("az-pending-quote");
    if (!box) return;
    const pq = state.pendingQuote;
    if (!pq || !String(pq.text || "").trim()) {
      box.hidden = true;
      return;
    }
    const meta = $("az-pq-meta");
    if (meta) meta.textContent = pq.page ? `引用 · p.${pq.page}` : "引用片段";
    const txt = $("az-pq-text");
    if (txt) txt.textContent = String(pq.text).replace(/\s+/g, " ").trim();
    box.hidden = false;
  }

  function sendPrompt(text, opts = {}) {
    const q = String(text || "").trim();
    if (!q || !state.bridge) return;
    const mergedOpts = Object.assign({}, opts);
    if (!mergedOpts.quote && state.pendingQuote && state.pendingQuote.text) {
      mergedOpts.quote = state.pendingQuote.text;
      mergedOpts.page = state.pendingQuote.page || null;
      mergedOpts.blockId = state.pendingQuote.blockId || "";
      state.pendingQuote = null;
      renderPendingQuote();
    }
    state.forceScrollBottomOnce = true;
    state.bridge.ask(q, mergedOpts);
  }

  function syncScopeSelectForVirtualScope() {
    const sel = $("az-scope");
    if (!sel) return;
    const itemOpt = sel.querySelector('option[value="item"]');
    if (itemOpt) {
      itemOpt.disabled = Boolean(state.isVirtualScope);
      itemOpt.hidden = Boolean(state.isVirtualScope);
    }
    if (state.isVirtualScope && sel.value === "item") {
      sel.value = state.scopeKind === "collection" ? "collection" : "library";
    }
  }

  function renderBatchParsePrompt(prompt) {
    state.batchParsePrompt = prompt || null;
    const modal = $("az-batch-parse-modal");
    if (!modal) return;
    if (!prompt || (!prompt.collectionPending && !prompt.libraryPending)) {
      modal.hidden = true;
      return;
    }
    const titleEl = $("az-bp-title");
    if (titleEl) {
      titleEl.textContent = prompt.isCloudMinerU ? "云端 MinerU 解析" : "解析未缓存文献";
    }
    const colBtn = $("az-bp-col");
    const libBtn = $("az-bp-lib");
    const hasCol = Boolean(prompt.collectionID && prompt.collectionPending > 0);
    const hasLib = Boolean(prompt.libraryPending > 0);
    const descEl = $("az-bp-desc");
    if (descEl) {
      if (hasCol) {
        const colName = prompt.collectionName || "当前分类";
        descEl.textContent = `本分类「${colName}」有 ${prompt.collectionPending} 篇待解析 · 全库共 ${prompt.libraryPending} 篇待解析`;
      } else {
        descEl.textContent = `当前文库有 ${prompt.libraryPending} 篇待解析 PDF`;
      }
    }
    if (colBtn) {
      colBtn.hidden = !hasCol;
      colBtn.textContent = `解析本分类 (${prompt.collectionPending})`;
    }
    if (libBtn) {
      libBtn.hidden = !hasLib;
      libBtn.textContent = `解析全库 (${prompt.libraryPending})`;
      libBtn.classList.toggle("az-btn-primary", !hasCol);
    }
    modal.hidden = false;
  }

  function renderBatchParseBar(bp) {
    state.batchParse = bp || null;
    const bar = $("az-batch-bar");
    if (!bar) return;
    if (!bp || !bp.total) {
      bar.hidden = true;
      return;
    }
    const pct = Math.max(0, Math.min(100, Math.round((bp.done / Math.max(1, bp.total)) * 100)));
    const fill = $("az-batch-fill");
    if (fill) fill.style.width = `${pct}%`;
    const text = $("az-batch-text");
    if (text) {
      if (bp.running) {
        const prefix = bp.isCloudMinerU ? "云端解析" : "解析中";
        text.textContent = `${prefix} ${bp.done}/${bp.total}${bp.currentTitle ? " · " + bp.currentTitle : ""}`;
      } else if (bp.aborted) {
        text.textContent = `已停止解析（${bp.succeeded}/${bp.total}）`;
      } else {
        text.textContent = `解析完成 ${bp.succeeded}/${bp.total}${bp.failed ? "（失败 " + bp.failed + "）" : ""}`;
      }
    }
    const stopBtn = $("az-batch-stop");
    if (stopBtn) stopBtn.textContent = bp.running ? "停止" : "关闭";
    bar.hidden = false;
  }

  function renderChips() {
    const box = $("az-chips");
    if (!box) return;
    box.textContent = "";
    if (state.isVirtualScope) {
      box.hidden = true;
      return;
    }
    const list = Array.isArray(state.paperPrompts) && state.paperPrompts.length
      ? state.paperPrompts
      : [{ id: "summary", label: "导读", prompt: "" }];
    for (const pp of list) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "az-chip";
      b.textContent = pp.label;
      b.addEventListener("click", () => triggerPaperPrompt(pp));
      box.appendChild(b);
    }
  }

  function renderBackends(presets, active, detected = {}) {
    const sel = $("az-backend");
    sel.textContent = "";
    const coreIds = new Set(["claude", "codex", "agy", active]);
    for (const p of Object.values(presets || {})) {
      const found = p.id === "custom" ? true : Boolean(detected[p.id]);
      if (!found && !coreIds.has(p.id) && p.id !== "custom") continue;
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = p.id === "custom" ? "自定义" : p.id;
      if (p.id === active) opt.selected = true;
      sel.appendChild(opt);
    }
    state.backend = active || "claude";
  }

  window.onAgentZoteroPanelUpdate = function (payload) {
    if (!payload) return;
    const prevScrollKey = getScrollKey();
    const streamEl = $("az-stream");
    const prevScrollTop = streamEl ? streamEl.scrollTop : 0;
    const prevWasNearBottom = isNearBottom(streamEl);
    saveCurrentScrollPosition(prevScrollKey);
    if (payload.theme) applyTheme(payload.theme);
    if (payload.font) applyFont(payload.font);
    if (payload.fontSize !== undefined || payload.lineHeight !== undefined) {
      applyTypography(payload.fontSize, payload.lineHeight);
    }
    if (payload.libraryScope && $("az-scope")) {
      $("az-scope").value = payload.libraryScope;
    }
    let scopeUiChanged = false;
    if (payload.isVirtualScope !== undefined && Boolean(payload.isVirtualScope) !== state.isVirtualScope) {
      state.isVirtualScope = Boolean(payload.isVirtualScope);
      scopeUiChanged = true;
    }
    if (payload.scopeKind !== undefined && payload.scopeKind !== state.scopeKind) {
      state.scopeKind = payload.scopeKind || "item";
      scopeUiChanged = true;
    }
    if (payload.literatureReviewLabel !== undefined && payload.literatureReviewLabel !== state.literatureReviewLabel) {
      state.literatureReviewLabel = payload.literatureReviewLabel || "综述";
      scopeUiChanged = true;
    }
    if (scopeUiChanged) {
      syncScopeSelectForVirtualScope();
      renderChips();
      renderCenterPresets();
      const chips = $("az-chips");
      if (chips) chips.hidden = !state.messages.length || state.isVirtualScope;
    }
    if (payload.batchParsePrompt !== undefined) {
      renderBatchParsePrompt(payload.batchParsePrompt);
    }
    if (payload.batchParse !== undefined) {
      renderBatchParseBar(payload.batchParse);
    }
    if (payload.itemKey !== undefined) {
      if (payload.itemKey !== state.itemKey && !payload.pendingQuote) {
        state.pendingQuote = null;
        renderPendingQuote();
      }
      state.itemKey = payload.itemKey;
    }
    if (payload.pendingQuote !== undefined) {
      state.pendingQuote = payload.pendingQuote && payload.pendingQuote.text ? payload.pendingQuote : null;
      renderPendingQuote();
      if (state.pendingQuote) {
        setTimeout(() => { try { $("az-input")?.focus(); } catch (e) {} }, 40);
      }
    }
    if (payload.title !== undefined) {
      state.title = payload.title;
      const bar = $("az-paper-bar");
      bar.hidden = !payload.title;
      $("az-paper-title").textContent = payload.title || "";
    }
    if (payload.customTemplate !== undefined) {
      state.customTemplate = payload.customTemplate;
    }
    const backendChanged = Boolean(payload.backend && payload.backend !== state.backend);
    if (backendChanged) {
      state.backend = payload.backend;
      if ($("az-backend")) $("az-backend").value = payload.backend;
      renderCliIcon(state.backend, state.customTemplate);
      resetModelsForBackendSwitch();
      refreshModelsForBackend(state.backend);
    } else if (payload.backend) {
      state.backend = payload.backend;
      if ($("az-backend")) $("az-backend").value = payload.backend;
      renderCliIcon(state.backend, state.customTemplate);
    } else if (payload.customTemplate !== undefined) {
      renderCliIcon(state.backend, state.customTemplate);
    }
    if (!backendChanged) {
      if (Array.isArray(payload.modelChoices)) {
        state.modelChoices = payload.modelChoices;
      }
      if (Array.isArray(payload.thinkingOptions)) {
        state.thinkingOptions = payload.thinkingOptions;
      }
      if (payload.model !== undefined) {
        state.model = payload.model || "";
      }
      if (payload.thinking !== undefined) {
        state.thinking = payload.thinking || "";
      }
      if (
        Array.isArray(payload.modelChoices) ||
        payload.model !== undefined
      ) {
        renderModelSelect();
      }
      if (
        Array.isArray(payload.thinkingOptions) ||
        payload.thinking !== undefined
      ) {
        renderThinkingSelect();
      }
    }
    if (Array.isArray(payload.sessions)) {
      state.sessions = payload.sessions;
    }
    if (payload.activeSessionId !== undefined) {
      state.activeSessionId = payload.activeSessionId || "";
    }
    if (Array.isArray(payload.sessions) || payload.activeSessionId !== undefined) {
      renderTabs();
    }
    const contextChanged = prevScrollKey !== getScrollKey();
    if (payload.streaming !== undefined) {
      state.streaming = Boolean(payload.streaming);
    }
    if (payload.citeIndex !== undefined) {
      state.citeIndex = payload.citeIndex || null;
      seedItemTitleCache(state.citeIndex);
      if (!Array.isArray(payload.messages) && state.messages.length > 0) {
        renderMessages({ contextChanged, prevScrollTop, wasNearBottom: prevWasNearBottom });
      }
    }
    if (Array.isArray(payload.quickPrompts)) {
      state.quickPrompts = payload.quickPrompts;
    }
    if (Array.isArray(payload.paperPrompts)) {
      state.paperPrompts = payload.paperPrompts;
      renderChips();
      renderCenterPresets();
    }
    if (Array.isArray(payload.messages)) {
      state.messages = payload.messages;
      renderMessages({ contextChanged, prevScrollTop, wasNearBottom: prevWasNearBottom });
    }
    if (payload.streaming !== undefined || payload.statusText !== undefined) {
      updateStreamingUI(
        payload.streaming !== undefined ? payload.streaming : state.streaming,
        payload.statusText,
      );
    }
  };

  let _started = false;

  window.initAgentZoteroPanel = function (init) {
    if (_started) return;
    _started = true;

    state.bridge = init.bridge || window.AgentZoteroPanelBridge;
    state.md = init.md || window.AgentZoteroPanelMarkdown;
    state.presets = init.presets || {};
    state.quickPrompts = init.quickPrompts || [];
    state.paperPrompts = init.paperPrompts || init.snapshot?.paperPrompts || [];

    if (state.bridge && typeof state.bridge.setEventListener === "function") {
      state.bridge.setEventListener(window.onAgentZoteroPanelUpdate);
    }

    applyTheme(init.theme || "light");
    if (window.matchMedia && typeof window.matchMedia === "function") {
      try {
        const mq = window.matchMedia("(prefers-color-scheme: dark)");
        if (typeof mq.addEventListener === "function") {
          mq.addEventListener("change", (ev) => {
            const host = getHostAPI();
            const next =
              host && typeof host.getReadingTheme === "function"
                ? host.getReadingTheme()
                : ev.matches
                ? "black"
                : "light";
            applyTheme(next);
          });
        }
      } catch (e) {}
    }
    applyFont(init.font || init.snapshot?.font || "serif");
    applyTypography(init.fontSize ?? init.snapshot?.fontSize, init.lineHeight ?? init.snapshot?.lineHeight);
    state.customTemplate = init.customTemplate || init.snapshot?.customTemplate || "";
    state.citeIndex = init.citeIndex || init.snapshot?.citeIndex || null;
    seedItemTitleCache(state.citeIndex);
    state.sessions = init.sessions || init.snapshot?.sessions || [];
    state.activeSessionId = init.activeSessionId || init.snapshot?.activeSessionId || "";
    state.model = init.model || init.snapshot?.model || "";
    state.thinking = init.thinking || init.snapshot?.thinking || "";
    state.modelChoices = init.modelChoices || init.snapshot?.modelChoices || [];
    state.thinkingOptions = init.thinkingOptions || init.snapshot?.thinkingOptions || [""];
    state.isVirtualScope = Boolean(init.isVirtualScope ?? init.snapshot?.isVirtualScope);
    state.scopeKind = init.scopeKind || init.snapshot?.scopeKind || "item";
    state.literatureReviewLabel = init.literatureReviewLabel || init.snapshot?.literatureReviewLabel || "综述";
    renderBackends(state.presets, init.backend || "claude", init.detected || {});
    renderCliIcon(state.backend, state.customTemplate);
    renderTabs();
    renderModelSelect();
    renderThinkingSelect();
    if ($("az-scope")) {
      $("az-scope").value = init.libraryScope || init.snapshot?.libraryScope || "item";
    }
    syncScopeSelectForVirtualScope();
    renderChips();
    renderCenterPresets();
    refreshModelsForBackend(state.backend);

    $("az-backend").addEventListener("change", (ev) => {
      state.backend = ev.target.value;
      renderCliIcon(state.backend, state.customTemplate);
      resetModelsForBackendSwitch();
      state.bridge?.setBackend(state.backend);
      refreshModelsForBackend(state.backend);
    });
    $("az-scope")?.addEventListener("change", (ev) => {
      state.bridge?.setLibraryScope?.(ev.target.value);
    });
    $("az-model")?.addEventListener("change", (ev) => {
      const val = ev.target.value;
      if (val === "__custom__") {
        const modal = $("az-model-modal");
        const inp = $("az-custom-model-input");
        if (modal && inp) {
          inp.value = state.model || "";
          modal.hidden = false;
          setTimeout(() => inp.focus(), 20);
        }
        ev.target.value = state.model || "";
        return;
      }
      state.model = val;
      ev.target.title = val ? `当前模型：${val}` : "切换模型（默认）";
      renderThinkingSelect();
      state.bridge?.setModelForBackend?.(state.backend, val);
    });
    $("az-model-cancel")?.addEventListener("click", () => {
      const m = $("az-model-modal");
      if (m) m.hidden = true;
    });
    $("az-model-save")?.addEventListener("click", () => {
      const inp = $("az-custom-model-input");
      const m = $("az-model-modal");
      const val = inp ? inp.value.trim() : "";
      if (m) m.hidden = true;
      state.model = val;
      if (val && !state.modelChoices.some((item) => normalizeModelEntry(item).id === val)) {
        state.modelChoices.unshift({ id: val, label: shortModelLabel(val) });
      }
      renderModelSelect();
      renderThinkingSelect();
      state.bridge?.setModelForBackend?.(state.backend, val);
    });
    $("az-custom-model-input")?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        $("az-model-save")?.click();
      } else if (ev.key === "Escape") {
        $("az-model-cancel")?.click();
      }
    });
    $("az-rename-cancel")?.addEventListener("click", () => closeRenameModal());
    $("az-rename-modal")?.addEventListener("click", (ev) => {
      if (ev.target === $("az-rename-modal")) closeRenameModal();
    });
    $("az-rename-save")?.addEventListener("click", async () => {
      const inp = $("az-rename-input");
      const val = inp ? inp.value.trim() : "";
      const targetId = state.renameTargetId;
      if (!val || !targetId) {
        closeRenameModal();
        return;
      }
      await state.bridge?.renameSession?.(targetId, val);
      closeRenameModal();
      toast("已重命名");
    });
    $("az-rename-input")?.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        $("az-rename-save")?.click();
      } else if (ev.key === "Escape") {
        closeRenameModal();
      }
    });
    $("az-rename-ai")?.addEventListener("click", async () => {
      const targetId = state.renameTargetId;
      const aiBtn = $("az-rename-ai");
      const saveBtn = $("az-rename-save");
      if (!targetId || state.renamingByAi) return;
      state.renamingByAi = true;
      if (aiBtn) {
        aiBtn.disabled = true;
        aiBtn.textContent = "命名中…";
      }
      if (saveBtn) saveBtn.disabled = true;
      try {
        const res = await state.bridge?.autoNameSession?.(targetId);
        if (res && res.title) {
          closeRenameModal();
          toast(`已由 Agent 命名：${res.title}`);
        }
      } catch (e) {
        toast(`Agent 命名失败：${e && e.message ? e.message : e}`);
      } finally {
        state.renamingByAi = false;
        if (aiBtn) {
          aiBtn.disabled = false;
          aiBtn.textContent = "Agent 命名";
        }
        if (saveBtn) saveBtn.disabled = false;
      }
    });
    $("az-thinking")?.addEventListener("change", (ev) => {
      const val = ev.target.value;
      state.thinking = val;
      ev.target.title = `思考深度：${THINKING_LABELS[val] || val || "默认"}`;
      state.bridge?.setThinkingForBackend?.(state.backend, val);
    });
    $("btn-new-tab")?.addEventListener("click", () => state.bridge?.createSession?.());
    $("az-pq-clear")?.addEventListener("click", () => {
      state.pendingQuote = null;
      renderPendingQuote();
    });
    $("btn-clear").addEventListener("click", () => state.bridge?.clearChat());
    $("btn-close").addEventListener("click", () => state.bridge?.closePanel());
    $("btn-stop").addEventListener("click", () => state.bridge?.stop());

    const closeBatchModal = () => {
      const m = $("az-batch-parse-modal");
      if (m) m.hidden = true;
      state.batchParsePrompt = null;
      state.bridge?.dismissBatchParsePrompt?.();
    };
    $("az-bp-skip")?.addEventListener("click", closeBatchModal);
    $("az-batch-parse-modal")?.addEventListener("click", (ev) => {
      if (ev.target === $("az-batch-parse-modal")) closeBatchModal();
    });
    $("az-bp-col")?.addEventListener("click", () => {
      const p = state.batchParsePrompt;
      if (!p || !p.collectionID) return;
      const m = $("az-batch-parse-modal");
      if (m) m.hidden = true;
      state.bridge?.startBatchParse?.({
        scope: "collection",
        collectionID: p.collectionID,
        libraryID: p.libraryID,
        scopeLabel: p.collectionName || "本分类",
      });
    });
    $("az-bp-lib")?.addEventListener("click", () => {
      const p = state.batchParsePrompt;
      if (!p) return;
      const m = $("az-batch-parse-modal");
      if (m) m.hidden = true;
      state.bridge?.startBatchParse?.({
        scope: "library",
        libraryID: p.libraryID,
        scopeLabel: p.libraryName || "全库",
      });
    });
    $("az-batch-stop")?.addEventListener("click", () => {
      state.bridge?.stopBatchParse?.();
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        const m = $("az-batch-parse-modal");
        if (m && !m.hidden) closeBatchModal();
      }
    });

    const submit = () => {
      const inp = $("az-input");
      const q = inp.value.trim();
      if (!q) return;
      inp.value = "";
      sendPrompt(q);
    };
    $("btn-send").addEventListener("click", submit);
    $("az-input").addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) {
        ev.preventDefault();
        submit();
      }
    });

    const streamEl = $("az-stream");
    if (streamEl) {
      streamEl.addEventListener(
        "scroll",
        () => {
          saveCurrentScrollPosition();
          updateActiveTurnFromScroll();
        },
        { passive: true },
      );
      for (const evt of ["wheel", "pointerdown", "touchstart"]) {
        streamEl.addEventListener(evt, () => cancelPendingScrollRestore(), { passive: true });
      }
    }
    const turnNav = $("az-turn-nav");
    if (turnNav) {
      turnNav.addEventListener("mouseenter", () => {
        const activeBtn = $("az-turn-popover")?.querySelector(".az-turn-item.active");
        if (activeBtn && typeof activeBtn.scrollIntoView === "function") {
          activeBtn.scrollIntoView({ block: "nearest" });
        }
      });
    }

    if (init.snapshot) window.onAgentZoteroPanelUpdate(init.snapshot);
  };

  function getHostAPI() {
    const candidates = [window.parent, window.top, window.opener];
    for (const w of candidates) {
      try {
        if (w && w.Zotero && w.Zotero.AgentZotero) return w.Zotero.AgentZotero;
      } catch (e) {}
    }
    return null;
  }

  async function selfBoot(attempt = 0) {
    if (_started) return;
    const host = getHostAPI();
    if (host && typeof host.getAgentBootstrap === "function") {
      try {
        if (typeof host.getReadingTheme === "function") {
          applyTheme(host.getReadingTheme());
        }
        const boot = await host.getAgentBootstrap();
        if (boot && boot.bridge) {
          window.initAgentZoteroPanel(boot);
          return;
        }
      } catch (e) {
        if ($("az-status")) $("az-status").textContent = `初始化失败：${e.message || e}`;
        return;
      }
    }
    if (attempt < 30) {
      setTimeout(() => selfBoot(attempt + 1), 100);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => selfBoot(0), { once: true });
  } else {
    selfBoot(0);
  }
})();
