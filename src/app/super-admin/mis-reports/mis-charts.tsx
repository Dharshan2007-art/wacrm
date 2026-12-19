"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const PIE_COLORS = [
  "hsl(var(--primary))",
  "#64748b",
  "#0ea5e9",
  "#22c55e",
  "#f59e0b",
  "#ef4444",
];

export default function MisCharts({
  registrationTrend,
  userTrend,
  planDistribution,
}: {
  registrationTrend: Array<{ date: string; count: number }>;
  userTrend: Array<{ date: string; count: number }>;
  planDistribution: Array<{ name: string; count: number }>;
}) {
  return (
    <div className="grid gap-3 xl:grid-cols-3">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Business registration trend</CardTitle>
        </CardHeader>
        <CardContent className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={registrationTrend}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="date" tick={{ fontSize: 9 }} hide={registrationTrend.length > 40} />
              <YAxis allowDecimals={false} width={24} tick={{ fontSize: 9 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="count"
                stroke="hsl(var(--primary))"
                fill="hsl(var(--primary) / 0.2)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">User growth trend</CardTitle>
        </CardHeader>
        <CardContent className="h-48">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={userTrend}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
              <XAxis dataKey="date" tick={{ fontSize: 9 }} hide={userTrend.length > 40} />
              <YAxis allowDecimals={false} width={24} tick={{ fontSize: 9 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="count"
                stroke="#0ea5e9"
                fill="#0ea5e933"
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Businesses by plan</CardTitle>
        </CardHeader>
        <CardContent className="h-48">
          {planDistribution.length === 0 ? (
            <p className="text-sm text-muted-foreground">No subscription plan data.</p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={planDistribution}
                  dataKey="count"
                  nameKey="name"
                  outerRadius={70}
                  label
                >
                  {planDistribution.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
