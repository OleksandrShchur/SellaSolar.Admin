import { useEffect, useState } from 'react'
import {
  Alert,
  Box,
  List,
  ListItemButton,
  ListItemText,
  Stack,
  Typography,
} from '@mui/material'
import { Link as RouterLink } from 'react-router-dom'
import { projectsApi } from '../api'
import type { ProjectListItem } from '../api/types'
import { formatProjectPeriod } from '../utils/labels'
import { ProjectStatusChip } from '../components/StatusChips'
import { surfaceSx, panelPad } from '../components/DetailPanel'
import { JobListSkeleton } from '../components/PageSkeletons'
import { AnimatePresence, AnimatedList, AnimatedListItem } from '../motion/AnimatedList'

export default function MyJobsPage() {
  const [rows, setRows] = useState<ProjectListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      setLoading(true)
      setError(null)
      try {
        setRows(await projectsApi.mine())
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Не вдалося завантажити завдання')
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  return (
    <Stack spacing={2.5}>
      {error && (
        <Alert severity="error" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {loading ? (
        <JobListSkeleton />
      ) : rows.length === 0 ? (
        <Box
          sx={{
            p: panelPad,
            ...surfaceSx,
          }}
        >
          <Typography color="text.secondary">На вас ще не призначено жодного проекту.</Typography>
        </Box>
      ) : (
        <Box
          sx={{
            ...surfaceSx,
            overflow: 'hidden',
          }}
        >
          <AnimatedList>
            <List disablePadding>
              <AnimatePresence initial={false} mode="popLayout">
                {rows.map((row) => (
                  <AnimatedListItem key={row.id} id={row.id}>
                    <ListItemButton
                      component={RouterLink}
                      to={`/projects/${row.id}`}
                      divider
                      sx={{ px: panelPad, py: panelPad }}
                    >
                      <ListItemText
                        primary={
                          <Typography fontWeight={600} component="span">
                            {row.name}
                          </Typography>
                        }
                        secondary={`${row.address} · ${row.customerName} · ${formatProjectPeriod(row.startDate, row.endDate, row.status)}`}
                      />
                      <ProjectStatusChip status={row.status} />
                    </ListItemButton>
                  </AnimatedListItem>
                ))}
              </AnimatePresence>
            </List>
          </AnimatedList>
        </Box>
      )}
    </Stack>
  )
}
