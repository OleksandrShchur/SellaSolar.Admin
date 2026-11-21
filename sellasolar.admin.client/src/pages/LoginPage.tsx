import { useEffect, useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  IconButton,
  InputAdornment,
  Stack,
  TextField,
  Typography,
} from '@mui/material'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'
import { useAuth } from '../auth/AuthContext'
import { useSettings } from '../settings/SettingsContext'
import { resolvePostLoginPath } from '../auth/routeAccess'
import { brandColors } from '../theme'
import { ensureCsrfToken } from '../api/client'
import { digitsOnly, formatPhoneInput } from '../utils/labels'

export default function LoginPage() {
  const { user, login } = useAuth()
  const { logoUrl, companyName } = useSettings()
  const navigate = useNavigate()
  const location = useLocation()
  const requestedFrom = (location.state as { from?: string } | null)?.from

  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void ensureCsrfToken().catch(() => {
      setError('Не вдалося ініціалізувати захищене з’єднання. Оновіть сторінку.')
    })
  }, [])

  if (user) {
    return <Navigate to={resolvePostLoginPath(requestedFrom, user.roles)} replace />
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError(null)
    try {
      const currentUser = await login(digitsOnly(phone), password)
      navigate(resolvePostLoginPath(requestedFrom, currentUser.roles), { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не вдалося увійти')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Box
      sx={{
        minHeight: '100dvh',
        display: 'grid',
        placeItems: 'center',
        px: 2,
        py: 4,
        backgroundColor: brandColors.morningBg,
      }}
    >
      <Card
        elevation={1}
        sx={{
          width: '100%',
          maxWidth: 420,
          borderRadius: 2,
        }}
      >
        <CardContent sx={{ p: { xs: 3, sm: 4 } }}>
          <Stack spacing={3} component="form" onSubmit={submit}>
            <Stack spacing={1} alignItems="center" textAlign="center">
              {logoUrl && (
                <Box
                  component="img"
                  src={logoUrl}
                  alt={companyName || 'Sella Solar'}
                  sx={{ height: 72, maxWidth: 220, objectFit: 'contain', display: 'block', mb: 1 }}
                />
              )}
              <Typography variant="h5" fontWeight={800} sx={{ fontFamily: '"Sora", system-ui, sans-serif' }}>
                {companyName || 'Sella Solar'}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Увійдіть за номером телефону та паролем
              </Typography>
            </Stack>

            {error && (
              <Alert severity="error" variant="outlined">
                {error}
              </Alert>
            )}

            <TextField
              label="Телефон"
              value={phone}
              onChange={(e) => setPhone(formatPhoneInput(e.target.value))}
              autoComplete="tel"
              inputMode="numeric"
              placeholder="098 244 11 70"
              helperText="Формат: 0XX XXX XX XX"
              required
              fullWidth
              disabled={loading}
            />

            <TextField
              label="Пароль"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
              fullWidth
              disabled={loading}
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton
                      aria-label={showPassword ? 'Приховати пароль' : 'Показати пароль'}
                      onClick={() => setShowPassword((v) => !v)}
                      edge="end"
                    >
                      {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />

            <Button type="submit" variant="contained" color="primary" size="large" disabled={loading}>
              {loading ? 'Вхід…' : 'Увійти'}
            </Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  )
}
