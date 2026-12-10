import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

interface LeaderboardEntry {
  name: string;
  domains?: { name: string } | null;
  avg_score: number;
  eval_count: number;
}

export function exportLeaderboardPDF(
  leaderboard: LeaderboardEntry[],
  hackathonName: string,
  winnerCount: number
) {
  const doc = new jsPDF();

  // Title
  doc.setFontSize(20);
  doc.setTextColor(88, 28, 255);
  doc.text("Leaderboard Report", 14, 22);

  // Subtitle
  doc.setFontSize(12);
  doc.setTextColor(100, 100, 100);
  doc.text(hackathonName, 14, 30);
  doc.text(`Generated: ${new Date().toLocaleDateString()}`, 14, 37);

  // Table
  const tableData = leaderboard.map((team, i) => {
    const medal = i === 0 ? "1st" : i === 1 ? "2nd" : i === 2 ? "3rd" : `#${i + 1}`;
    const isWinner = i < winnerCount;
    return [
      medal,
      team.name,
      (team.domains as any)?.name || "—",
      String(team.avg_score),
      String(team.eval_count),
      isWinner ? "Winner" : "",
    ];
  });

  autoTable(doc, {
    startY: 44,
    head: [["Rank", "Team", "Domain", "Avg Score", "Evaluations", "Status"]],
    body: tableData,
    theme: "grid",
    headStyles: {
      fillColor: [88, 28, 255],
      textColor: 255,
      fontStyle: "bold",
    },
    styles: {
      fontSize: 10,
      cellPadding: 4,
    },
    didParseCell: (data) => {
      // Highlight winner rows
      if (data.section === "body" && data.row.index < winnerCount) {
        data.cell.styles.fillColor = [245, 240, 255];
        data.cell.styles.fontStyle = "bold";
      }
    },
  });

  // Footer
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(150);
    doc.text(
      `HackManager — Page ${i} of ${pageCount}`,
      doc.internal.pageSize.getWidth() / 2,
      doc.internal.pageSize.getHeight() - 10,
      { align: "center" }
    );
  }

  doc.save(`leaderboard-${hackathonName.toLowerCase().replace(/\s+/g, "-")}.pdf`);
}
