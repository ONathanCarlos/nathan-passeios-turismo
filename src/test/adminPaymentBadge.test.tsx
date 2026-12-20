import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AdminPaymentBadge } from "@/components/admin/AdminPaymentBadge";
afterEach(cleanup);
describe("status de pagamento é separado do andamento da reserva",()=>{
  it.each([
    ["pending","Pagamento aguardando confirmação"],
    ["paid","Pagamento aprovado"],
    ["closed","Pagamento não concluído"],
    ["payment_review","Pagamento em revisão"],
  ])("shows only the approved status label for %s",(value,label)=>{
    render(<AdminPaymentBadge status={value}/>);
    expect(screen.getByText(label)).toBeVisible();
    expect(screen.queryByText(/vaga garantida|concluída/i)).not.toBeInTheDocument();
  });
  it("makes no assumption for legacy records or unexpected provider text",()=>{
    const {container,rerender}=render(<AdminPaymentBadge status={undefined}/>);
    expect(container).toBeEmptyDOMElement();
    rerender(<AdminPaymentBadge status="approved"/>);
    expect(container).toBeEmptyDOMElement();
  });
});
