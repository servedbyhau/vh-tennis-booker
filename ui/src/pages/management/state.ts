import { useOutletContext } from "react-router";

/** What the sections keep while another one shows. */
export interface ManagementState {
  /** Whether the History lists dry runs too. */
  withDry: boolean;
  onWithDry: (on: boolean) => void;
}

/** Read what the page of sections keeps for them. */
export function useManagement(): ManagementState {
  return useOutletContext<ManagementState>();
}
