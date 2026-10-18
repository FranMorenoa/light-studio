/**
 * WorkbenchTable——工作台数据表（展示型）。
 *
 * 阶段 2 第一波只做静态渲染：列与行都是纯数据，排序/筛选/虚拟化等行为
 * 后续由 `@tanstack/react-table`（数据件层）在此组件内部替换，签名不变。
 */
import type { ReactElement } from 'react';

export interface WorkbenchTableColumn {
  readonly key: string;
  readonly label: string;
}

export interface WorkbenchTableProps {
  readonly columns: readonly WorkbenchTableColumn[];
  readonly rows: readonly Readonly<Record<string, string>>[];
}

export function WorkbenchTable(props: WorkbenchTableProps): ReactElement {
  return (
    <table className="psb-workbench-table" data-psb="workbench-table">
      <thead>
        <tr>
          {props.columns.map((column) => (
            <th key={column.key} scope="col">
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row, index) => (
          <tr key={row['id'] ?? String(index)}>
            {props.columns.map((column) => (
              <td key={column.key}>{row[column.key] ?? ''}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
