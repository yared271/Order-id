export type PrintOrientation = 'normal' | 'reverse' | 'flip_reverse';

export type SheetLayout = 'strip' | 'a4';

export type LayoutMode = 'default' | 'custom';

export type OutputFormat = 'jpg' | 'png';

export type DownGapLevel = 1 | 2 | 3 | 4;

export type FitMode = 'cover' | 'contain';

export type ReverseStyle = 'swap' | 'rotate180';

export type ActiveTab = 'bot' | 'preview' | 'code';

export type UploadTargetSide = 'auto' | 'front' | 'back';

export interface UploadedCardSide {
  id: string;
  dataUrl: string;
  fileName: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  rotation: 0 | 90 | 180 | 270;
}

export interface IdPair {
  id: string;
  index: number; // 1-based display number
  front?: UploadedCardSide;
  back?: UploadedCardSide;
  createdAt: number;
}

export interface PrintSettings {
  layoutMode: LayoutMode;
  sheetLayout: SheetLayout;
  dpi: 300 | 600;
  cardWidthCm: number; // Default 8.95 cm
  cardHeightCm: number; // Default 5.7 cm
  sideGapPx: number; // At 300 DPI (default 54px = small)
  downGapLevel: DownGapLevel; // 1-4 (default 4 = 27px at 300 DPI)
  topMarginPx: number; // At 300 DPI (default 15px)
  format: OutputFormat; // 'jpg' | 'png'
  cardBorder: boolean;
  cropMarks: boolean;
  foldLine: boolean;
  fitMode: FitMode;
  quality: number; // 0.7 - 1.0
  reverseStyle: ReverseStyle;
}

export interface GeneratedOrder {
  id: string;
  fileName: string;
  blobUrl: string;
  fileSizeBytes: number;
  widthPx: number;
  heightPx: number;
  dpi: number;
  format: OutputFormat;
  orientation: PrintOrientation;
  sheetLayout: SheetLayout;
  idCount: number;
  pageNumber: number;
  totalPages: number;
  createdAt: number;
}

export interface OrderHistoryEntry {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  widthPx: number;
  heightPx: number;
  dpi: number;
  format: OutputFormat;
  orientation: PrintOrientation;
  idCount: number;
  createdAt: number;
}

export type MessageKind =
  | 'welcome'
  | 'text'
  | 'photo_front'
  | 'photo_back'
  | 'orientation_prompt'
  | 'generated_order'
  | 'settings_panel'
  | 'reset_done';

export interface ChatMessage {
  id: string;
  sender: 'bot' | 'user';
  kind: MessageKind;
  text: string;
  timestamp: number;
  cardSide?: UploadedCardSide;
  pairId?: string;
  pairSide?: 'front' | 'back';
  pairIndex?: number;
  totalPairs?: number;
  orders?: GeneratedOrder[];
  orientation?: PrintOrientation;
  idCount?: number;
  dpi?: number;
  format?: OutputFormat;
  showOrientationButtons?: boolean;
  showResetButton?: boolean;
  showSideActions?: boolean;
}

export interface TelegramBotState {
  running: boolean;
  starting: boolean;
  botUsername: string | null;
  lastError: string | null;
  lastStartedAt: number | null;
  activeSessions: number;
  processedOrders: number;
}

export interface TelegramStatus {
  configured: boolean;
  hasToken: boolean;
  hasChatId: boolean;
  bot?: TelegramBotState;
}

export type OrderSendStatus = 'idle' | 'sending' | 'sent' | 'error';

export interface OrderSendState {
  status: OrderSendStatus;
  message?: string;
}
