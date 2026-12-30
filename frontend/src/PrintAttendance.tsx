import { createPortal } from "react-dom";
import { Printer } from "lucide-react";
import { Button } from "./components/ui/button";
import { Table,TableBody,TableCell,TableHead,TableHeader,TableRow } from "./components/ui/table";

type PeriodSummary = {
  from:string; to:string;
  summary:Record<string,number>;
  students:{code:string; name:string; summary:Record<string,number>}[];
};
const columns = ["present","absent","late","excused"];
export function PrintAttendance({classCode,data}:{classCode:string;data:PeriodSummary}){
  return <>
    <Button variant="outline" onClick={()=>window.print()}><Printer aria-hidden/>In báo cáo</Button>
    {createPortal(<section id="attendance-print">
      <h1 className="text-xl font-semibold">Điểm danh lớp {classCode}</h1>
      <p className="my-3">Từ {data.from} đến {data.to} · Đơn vị tính theo lượt</p>
      <Table>
        <TableHeader><TableRow>{["Mã","Học sinh","Có mặt","Vắng","Muộn","Có phép"].map(label=><TableHead key={label}>{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>
          {data.students.map(s=><TableRow key={s.code}><TableCell>{s.code}</TableCell><TableCell>{s.name}</TableCell>{columns.map(k=><TableCell key={k}>{s.summary[k]??0}</TableCell>)}</TableRow>)}
          <TableRow><TableCell colSpan={2}>Tổng lượt</TableCell>{columns.map(k=><TableCell key={k}>{data.summary[k]??0}</TableCell>)}</TableRow>
        </TableBody>
      </Table>
    </section>,document.body)}
  </>;
}
