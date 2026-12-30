import { NextResponse } from 'next/server'

export async function GET() {
  return NextResponse.json(
    { mode: 'local', endpoint: '/api/uploads' },
    { status: 200 },
  )
}

export async function POST() {
  return NextResponse.json(
    { error: 'Penyimpanan menggunakan server lokal. Gunakan POST /api/uploads.' },
    { status: 410 },
  )
}
