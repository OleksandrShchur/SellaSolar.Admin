import { Pagination, Stack, Typography } from '@mui/material'

export const MOBILE_LIST_PAGE_SIZE = 10

type Props = {
  page: number
  pageSize: number
  total: number
  onChange: (page: number) => void
}

export default function MobileListPagination({ page, pageSize, total, onChange }: Props) {
  const pageCount = Math.ceil(total / pageSize)
  if (pageCount <= 1) return null

  const start = (page - 1) * pageSize + 1
  const end = Math.min(page * pageSize, total)

  return (
    <Stack
      direction={{ xs: 'column', sm: 'row' }}
      justifyContent="space-between"
      alignItems="center"
      spacing={1}
      sx={{ pt: 1.5 }}
    >
      <Typography variant="body2" color="text.secondary">
        Показано {start}–{end} із {total}
      </Typography>
      <Pagination
        count={pageCount}
        page={page}
        onChange={(_, nextPage) => onChange(nextPage)}
        size="small"
        siblingCount={0}
        boundaryCount={1}
        aria-label="Сторінки списку"
      />
    </Stack>
  )
}
