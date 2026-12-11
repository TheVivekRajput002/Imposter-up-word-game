import { NextResponse } from 'next/server';
import { getCategoryInfos } from '@/game/words';

export function GET() {
  return NextResponse.json({ categories: getCategoryInfos() });
}
