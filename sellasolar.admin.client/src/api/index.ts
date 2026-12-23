import { apiGet, apiGetBlob, apiPostBlob, apiSend, apiUpload, type UploadProgress } from './client'
import type {
  AppRole,
  AppSettings,
  AssignedProjectListItem,
  CurrentUser,
  NonCatalogPurchaseRequest,
  ProjectDetail,
  ProjectExpense,
  ProjectItem,
  ProjectListItem,
  ProjectPayment,
  ProjectPhoto,
  ProjectReportReadiness,
  ProjectStatus,
  ProjectWorker,
  UpdateAppSettingsRequest,
  WarehouseItemDetail,
  WarehouseItemList,
  WarehouseStockLot,
  UserListItem,
  WorkerType,
} from './types'

export const authApi = {
  me: () => apiGet<CurrentUser>('/api/auth/me'),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    apiSend<void>('/api/auth/change-password', 'POST', body),
}

export const usersApi = {
  list: (params?: {
    role?: AppRole | ''
    isActive?: boolean
    isBlocked?: boolean
    search?: string
  }) =>
    apiGet<UserListItem[]>(
      `/api/users${qs({
        role: params?.role,
        isActive: params?.isActive,
        isBlocked: params?.isBlocked,
        search: params?.search,
      })}`,
    ),
  workersForAssignment: () => apiGet<UserListItem[]>('/api/users/workers'),
  get: (id: string) => apiGet<UserListItem>(`/api/users/${id}`),
  assignedProjects: (id: string, scope: 'active' | 'finished' = 'active') =>
    apiGet<AssignedProjectListItem[]>(`/api/users/${id}/projects${qs({ scope })}`),
  create: (body: {
    password?: string | null
    fullName: string
    role: AppRole
    phone: string
    workerType?: WorkerType | null
    cardNumber?: string | null
  }) => apiSend<UserListItem>('/api/users', 'POST', body),
  update: (
    id: string,
    body: {
      fullName: string
      role: AppRole
      phone: string
      workerType?: WorkerType | null
      cardNumber?: string | null
    },
  ) => apiSend<UserListItem>(`/api/users/${id}`, 'PUT', body),
  resetPassword: (id: string, body: { newPassword: string }) =>
    apiSend<void>(`/api/users/${id}/reset-password`, 'POST', body),
  activate: (id: string) => apiSend<void>(`/api/users/${id}/activate`, 'POST'),
  deactivate: (id: string) => apiSend<void>(`/api/users/${id}/deactivate`, 'POST'),
  block: (id: string) => apiSend<void>(`/api/users/${id}/block`, 'POST'),
  unblock: (id: string) => apiSend<void>(`/api/users/${id}/unblock`, 'POST'),
}

function qs(params: Record<string, string | boolean | undefined | null>): string {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined || value === null || value === '') return
    search.set(key, String(value))
  })
  const value = search.toString()
  return value ? `?${value}` : ''
}

export const projectsApi = {
  list: (status?: string, search?: string) =>
    apiGet<ProjectListItem[]>(`/api/projects${qs({ status, search })}`),
  mine: () => apiGet<ProjectListItem[]>('/api/my-jobs'),
  getMine: (id: number) => apiGet<ProjectDetail>(`/api/my-jobs/${id}`),
  get: (id: number) => apiGet<ProjectDetail>(`/api/projects/${id}`),
  create: (body: unknown) => apiSend<ProjectDetail>('/api/projects', 'POST', body),
  update: (id: number, body: unknown) => apiSend<ProjectDetail>(`/api/projects/${id}`, 'PUT', body),
  updateStatus: (id: number, status: ProjectStatus) =>
    apiSend<ProjectDetail>(`/api/projects/${id}/status`, 'PATCH', { status }),
  remove: (id: number) => apiSend<void>(`/api/projects/${id}`, 'DELETE'),
  addItem: (
    id: number,
    body:
      | { warehouseItemId: number; quantityNeeded: number }
      | {
          quantityNeeded: number
          requestedName: string
          requestedCategory: string
          requestedUnit: string
          currency: string
        },
  ) => apiSend<ProjectItem>(`/api/projects/${id}/items`, 'POST', body),
  updateItem: (id: number, itemId: number, quantityNeeded: number) =>
    apiSend<ProjectItem>(`/api/projects/${id}/items/${itemId}`, 'PUT', { quantityNeeded }),
  setItemAllocations: (
    id: number,
    itemId: number,
    allocations: { warehouseStockLotId: number; quantity: number }[],
  ) =>
    apiSend<ProjectItem>(`/api/projects/${id}/items/${itemId}/allocations`, 'PUT', { allocations }),
  setItemSerials: (
    id: number,
    itemId: number,
    units: { unitId: number; serialNumber?: string | null }[],
  ) => apiSend<ProjectItem>(`/api/projects/${id}/items/${itemId}/serials`, 'PUT', { units }),
  removeItem: (id: number, itemId: number) =>
    apiSend<void>(`/api/projects/${id}/items/${itemId}`, 'DELETE'),
  assignWorker: (id: number, userId: string, roleOnProject?: string) =>
    apiSend<ProjectWorker>(`/api/projects/${id}/workers`, 'POST', { userId, roleOnProject }),
  removeWorker: (id: number, assignmentId: number) =>
    apiSend<void>(`/api/projects/${id}/workers/${assignmentId}`, 'DELETE'),
  uploadPhoto: (id: number, file: File, caption?: string, onProgress?: (progress: UploadProgress) => void) => {
    const form = new FormData()
    form.append('file', file)
    if (caption) form.append('caption', caption)
    return apiUpload<ProjectPhoto>(`/api/projects/${id}/photos`, form, onProgress)
  },
  removePhoto: (id: number, photoId: number) =>
    apiSend<void>(`/api/projects/${id}/photos/${photoId}`, 'DELETE'),
  addExpense: (
    id: number,
    body: {
      category: string
      amount: number
      expenseDate?: string | null
      notes?: string | null
      currency: string
    },
  ) => apiSend<ProjectExpense>(`/api/projects/${id}/expenses`, 'POST', body),
  updateExpense: (
    id: number,
    expenseId: number,
    body: {
      category: string
      amount: number
      expenseDate?: string | null
      notes?: string | null
      currency: string
    },
  ) => apiSend<ProjectExpense>(`/api/projects/${id}/expenses/${expenseId}`, 'PUT', body),
  removeExpense: (id: number, expenseId: number) =>
    apiSend<void>(`/api/projects/${id}/expenses/${expenseId}`, 'DELETE'),
  addPayment: (
    id: number,
    body: {
      amount: number
      paymentDate?: string | null
      notes?: string | null
      currency: string
    },
  ) => apiSend<ProjectPayment>(`/api/projects/${id}/payments`, 'POST', body),
  updatePayment: (
    id: number,
    paymentId: number,
    body: {
      amount: number
      paymentDate?: string | null
      notes?: string | null
      currency: string
    },
  ) => apiSend<ProjectPayment>(`/api/projects/${id}/payments/${paymentId}`, 'PUT', body),
  removePayment: (id: number, paymentId: number) =>
    apiSend<void>(`/api/projects/${id}/payments/${paymentId}`, 'DELETE'),
  reportReadiness: (id: number) =>
    apiGet<ProjectReportReadiness>(`/api/projects/${id}/report/readiness`),
  generateReport: (id: number) => apiGetBlob(`/api/projects/${id}/report`),
  updateCurrency: (id: number, currency: string | null) =>
    apiSend<ProjectDetail>(`/api/projects/${id}/currency`, 'PUT', { currency }),
  refreshExchangeRates: (id: number, forceRefresh = true) =>
    apiSend<ProjectDetail>(`/api/projects/${id}/exchange-rates/refresh`, 'POST', {
      forceRefresh,
    }),
  setManualExchangeRates: (
    id: number,
    body: {
      useManualExchangeRates: boolean
      rates?: { fromCurrency: string; rate: number }[]
    },
  ) => apiSend<ProjectDetail>(`/api/projects/${id}/exchange-rates/manual`, 'PUT', body),
}

export const warehouseApi = {
  list: (params?: {
    category?: string
    search?: string
    lowStockOnly?: boolean
    needsPurchaseOnly?: boolean
  }) =>
    apiGet<WarehouseItemList[]>(
      `/api/warehouse-items${qs({
        category: params?.category,
        search: params?.search,
        lowStockOnly: params?.lowStockOnly,
        needsPurchaseOnly: params?.needsPurchaseOnly,
      })}`,
    ),
  purchaseRequests: () => apiGet<NonCatalogPurchaseRequest[]>('/api/warehouse-items/purchase-requests'),
  addPurchaseRequestToCatalog: (projectItemId: number, body: { currency: string }) =>
    apiSend<WarehouseItemDetail>(
      `/api/warehouse-items/purchase-requests/${projectItemId}/add-to-catalog`,
      'POST',
      body,
    ),
  categories: () => apiGet<string[]>('/api/warehouse-items/categories'),
  get: (id: number) => apiGet<WarehouseItemDetail>(`/api/warehouse-items/${id}`),
  lots: (id: number) => apiGet<WarehouseStockLot[]>(`/api/warehouse-items/${id}/lots`),
  receive: (
    id: number,
    body: {
      quantity: number
      unitCost: number
      unitSellPrice: number
      supplier?: string | null
      notes?: string | null
      receivedAt?: string | null
      allocateToProjectItemId?: number | null
      allocateQuantity?: number | null
      serialNumbers?: (string | null)[]
    },
  ) => apiSend<WarehouseItemDetail>(`/api/warehouse-items/${id}/receive`, 'POST', body),
  updateUnitSerial: (id: number, unitId: number, serialNumber: string | null) =>
    apiSend<WarehouseItemDetail>(`/api/warehouse-items/${id}/units/${unitId}`, 'PUT', { serialNumber }),
  create: (body: unknown) => apiSend<WarehouseItemDetail>('/api/warehouse-items', 'POST', body),
  update: (id: number, body: unknown) =>
    apiSend<WarehouseItemDetail>(`/api/warehouse-items/${id}`, 'PUT', body),
  updateLot: (id: number, lotId: number, body: { unitSellPrice: number }) =>
    apiSend<WarehouseItemDetail>(`/api/warehouse-items/${id}/lots/${lotId}`, 'PUT', body),
  remove: (id: number) => apiSend<void>(`/api/warehouse-items/${id}`, 'DELETE'),
  removeLot: (id: number, lotId: number) =>
    apiSend<WarehouseItemDetail>(`/api/warehouse-items/${id}/lots/${lotId}`, 'DELETE'),
}

export const settingsApi = {
  get: () => apiGet<AppSettings>('/api/settings'),
  update: (body: UpdateAppSettingsRequest) =>
    apiSend<AppSettings>('/api/settings', 'PUT', body) as Promise<AppSettings>,
  sampleReport: (body?: UpdateAppSettingsRequest) =>
    body
      ? apiPostBlob('/api/settings/sample-report', body)
      : apiGetBlob('/api/settings/sample-report'),
}
