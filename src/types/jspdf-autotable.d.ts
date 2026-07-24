declare module "jspdf-autotable" {
  import type { jsPDF } from "jspdf";
  interface AutoTableOptions {
    startY?: number;
    head?: string[][];
    body?: (string | number)[][];
  }
  export default function autoTable(doc: jsPDF, options: AutoTableOptions): void;
}
