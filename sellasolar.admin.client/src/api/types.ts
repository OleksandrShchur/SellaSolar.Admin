export type ProjectStatus = 'Awaiting' | 'InProgress' | 'Completed'
export type WorkerType = 'Assembler' | 'Installer'
export type AppRole = 'Admin' | 'Worker'
export type InventoryCurrency = 'USD' | 'UAH' | 'EUR'

export interface CurrentUser {
  userId: string
  username: string
  fullName: string
  roles: AppRole[]
}

export interface UserListItem {
  id: string
  username: string
  fullName: string
  role: AppRole
  phone?: string | null
  workerType?: WorkerType | null
  cardNumber?: string | null
  isActive: boolean
  isBlocked: boolean
  blockedAt?: string | null
  failedLoginCount: number
  createdAt: string
}

export interface CustomData {
  key: string
  value: string
}

export interface ProjectListItem {
  id: number
  name: string
  address: string
  status: ProjectStatus
  customerName: string
  customerPhone: string
  startDate?: string | null
  endDate?: string | null
  createdAt: string
  assignedWorkerCount: number
  hasPurchaseNeeds: boolean
}

/** Project assigned to a user (admin user-detail view). */
export interface AssignedProjectListItem {
  id: number
  name: string
  address: string
  status: ProjectStatus
  customerName: string
  customerPhone: string
  startDate?: string | null
  endDate?: string | null
  createdAt: string
  assignmentId: number
  roleOnProject?: string | null
}

export interface ProjectItemLotAllocation {
  lotId: number
  unitCost: number
  unitSellPrice?: number | null
  quantity: number
  receivedAt: string
  quantityFreeOnLot?: number | null
}

export interface ProjectItem {
  id: number
  warehouseItemId?: number | null
  name: string
  category: string
  unit: string
  quantityNeeded: number
  quantityFromStock: number
  quantityToPurchase: number
  needsPurchase: boolean
  quantityInStock: number
  /** On-hand minus reserved by other open projects. */
  quantityAvailable: number
  isNonCatalog: boolean
  allocations: ProjectItemLotAllocation[]
  /** Sum of quantity × unitCost over allocations. */
  costFromStock?: number | null
  /** Sum of quantity × unitSellPrice when all lots have sell price. */
  sellFromStock?: number | null
  /** Warehouse item currency. */
  currency?: InventoryCurrency | string | null
  trackSerialNumber?: boolean
  hasManufacturerWarranty?: boolean
  warrantyYears?: number | null
  assignedSerials?: ProjectItemSerial[]
  availableSerials?: ProjectItemSerial[]
}

export interface ProjectItemSerial {
  unitId: number
  serialNumber?: string | null
  lotId?: number | null
}

export interface ProjectExchangeRate {
  fromCurrency: string
  rate: number
  rateDate: string
  fetchedAt: string
  source: string
}

export interface ProjectWorker {
  id: number
  userId: string
  fullName: string
  workerType?: WorkerType | null
  phone?: string | null
  roleOnProject?: string | null
  assignedAt: string
}

export interface ProjectPhoto {
  id: number
  url: string
  caption?: string | null
  uploadedAt: string
}

export interface ProjectExpense {
  id: number
  category: string
  amount: number
  expenseDate?: string | null
  notes?: string | null
  createdAt: string
  updatedAt: string
  /** USD / UAH / EUR */
  currency: InventoryCurrency | string
}

export interface ProjectPayment {
  id: number
  amount: number
  paymentDate?: string | null
  notes?: string | null
  createdAt: string
  updatedAt: string
  /** USD / UAH / EUR */
  currency: InventoryCurrency | string
}

/** Why a material blocks akt generation. */
export type ProjectReportBlockingReason = 'allocation' | 'sellPrice' | 'currency' | 'serialNumber'

export interface ProjectReportBlockingItem {
  name: string
  projectItemId: number
  warehouseItemId?: number | null
  reason: ProjectReportBlockingReason
}

export interface ProjectReportReadiness {
  canGenerate: boolean
  message?: string | null
  blockingItems: ProjectReportBlockingItem[]
}

export interface ProjectDetail {
  id: number
  name: string
  description?: string | null
  address: string
  status: ProjectStatus
  customerName: string
  customerPhone: string
  customerEmail?: string | null
  startDate?: string | null
  endDate?: string | null
  createdAt: string
  updatedAt: string
  /** Report equivalent currency. Required before generating akt. */
  currency?: InventoryCurrency | string | null
  useManualExchangeRates?: boolean
  exchangeRates: ProjectExchangeRate[]
  customData: CustomData[]
  items: ProjectItem[]
  workers: ProjectWorker[]
  photos: ProjectPhoto[]
  expenses: ProjectExpense[]
  payments: ProjectPayment[]
}

export interface WarehouseItemList {
  id: number
  name: string
  category: string
  unit: string
  quantityInStock: number
  /** On-hand minus reserved by open projects. */
  quantityAvailable: number
  supplier?: string | null
  notes?: string | null
  lowStockThreshold?: number | null
  /** USD / UAH / EUR. Null for legacy items until set. */
  currency?: InventoryCurrency | string | null
  isLowStock: boolean
  usedInProjectsCount: number
  quantityToOrder: number
  trackSerialNumber?: boolean
  hasManufacturerWarranty?: boolean
  warrantyYears?: number | null
}

export interface WarehouseLotProjectUsage {
  projectId: number
  projectName: string
  projectStatus: ProjectStatus
  quantityAllocated: number
}

export interface WarehouseStockLot {
  lotId: number
  unitCost: number
  unitSellPrice?: number | null
  quantityOnHand: number
  quantityReserved: number
  quantityFree: number
  receivedAt: string
  supplier?: string | null
  notes?: string | null
  /** Open projects (Awaiting / InProgress) that allocate from this lot. */
  usedInProjects: WarehouseLotProjectUsage[]
}

export interface WarehouseItemProjectUsage {
  projectId: number
  projectName: string
  projectStatus: ProjectStatus
  quantityNeeded: number
  quantityFromStock: number
  needsPurchase: boolean
}

export interface WarehouseItemDetail {
  id: number
  name: string
  category: string
  unit: string
  quantityInStock: number
  quantityAvailable: number
  supplier?: string | null
  notes?: string | null
  lowStockThreshold?: number | null
  /** USD / UAH / EUR. Null for legacy items until set. */
  currency?: InventoryCurrency | string | null
  isLowStock: boolean
  lots: WarehouseStockLot[]
  projects: WarehouseItemProjectUsage[]
  trackSerialNumber?: boolean
  hasManufacturerWarranty?: boolean
  warrantyYears?: number | null
  units?: WarehouseUnit[]
}

export interface WarehouseUnit {
  id: number
  serialNumber?: string | null
  lotId?: number | null
  projectItemId?: number | null
  projectId?: number | null
  projectName?: string | null
  projectStatus?: ProjectStatus | null
}

export interface NonCatalogPurchaseRequest {
  projectItemId: number
  projectId: number
  projectName: string
  projectStatus: ProjectStatus
  name: string
  category: string
  unit: string
  quantityToPurchase: number
  /** Set when already linked to catalog (may still have qty 0). */
  warehouseItemId?: number | null
}

export interface AppSettings {
  companyName: string
  sellerName: string
  bankName: string
  iban: string
  edrpou: string
  mfo: string
  phone: string
  address: string
  email: string
  currency: 'USD' | 'UAH' | 'EUR' | string
  installationWarrantyYears: number
  updatedAt: string
}

export interface UpdateAppSettingsRequest {
  companyName: string
  sellerName: string
  bankName: string
  iban: string
  edrpou: string
  mfo: string
  phone: string
  address: string
  email: string
  currency: string
  installationWarrantyYears: number
}
