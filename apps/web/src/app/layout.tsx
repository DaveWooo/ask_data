import type { Metadata } from 'next';
import './globals.css';
import { Suspense } from 'react';
import { AskDataProvider } from '@/context/AskDataContext';
import { AppShell } from '@/components/AppShell';

export const metadata: Metadata = {
  title: 'AskData — CRM 智能数据分析与治理工作台',
  description:
    '面向 CRM 数据与报告团队的 AI 数据智能体 Web 工作台：支持 SQL Server 2022 / MySQL 到 Databricks 多方言转译、DeepSeek 兼容接入、三层角色逐指标开放与本地沙箱归因报告。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>
        <AskDataProvider>
          <Suspense fallback={<div style={{ padding: 24, fontSize: 13 }}>正在加载工作台...</div>}>
            <AppShell>{children}</AppShell>
          </Suspense>
        </AskDataProvider>
      </body>
    </html>
  );
}
