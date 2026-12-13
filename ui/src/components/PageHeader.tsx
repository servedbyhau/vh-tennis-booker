import type { ReactNode } from "react";
import styles from "./PageHeader.module.css";
import { PageTitle } from "./PageTitle";

interface PageHeaderProps {
  /** The page's name: its h1, and the window's title. */
  title: string;
  /** One line under it: what the page is for. */
  description?: ReactNode;
  /** The page's own actions, right of the title. */
  actions?: ReactNode;
}

/** The top of a page: its name, what it is for, and its actions. */
export function PageHeader({ title, description, actions }: PageHeaderProps) {
  return (
    <header className={styles.header}>
      <PageTitle>{title}</PageTitle>
      <div className={styles.text}>
        <h1 className={styles.title}>{title}</h1>
        {description !== undefined && <p className={styles.description}>{description}</p>}
      </div>
      {actions !== undefined && <div className={styles.actions}>{actions}</div>}
    </header>
  );
}
