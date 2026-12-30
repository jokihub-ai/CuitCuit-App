import { NextResponse } from 'next/server'

export async function POST() {
  return NextResponse.json(
    { error: 'Penyimpanan menggunakan server lokal. Gunakan POST /api/uploads.' },
    { status: 410 },
  )
}
