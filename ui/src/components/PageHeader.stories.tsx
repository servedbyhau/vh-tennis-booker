import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { PageHeader } from "./PageHeader";

const meta = {
  title: "Layout/PageHeader",
  component: PageHeader,
  args: { title: "Lịch đặt", description: "Mỗi máy đặt một sân lúc 06:00." },
} satisfies Meta<typeof PageHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const WithActions: Story = {
  args: {
    actions: (
      <>
        <Button>
          <Icon name="play" />
          Chạy thử
        </Button>
        <Button variant="primary">Đặt ngay</Button>
      </>
    ),
  },
};
export const TitleOnly: Story = { args: { description: undefined } };
