import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stamp } from "./Stamp";

const meta = {
  title: "Status/Stamp",
  component: Stamp,
  args: { tone: "success", children: "Đã đặt 2/2" },
  argTypes: {
    tone: { control: "inline-radio", options: ["success", "warning", "danger", "info", "neutral"] },
    size: { control: "inline-radio", options: ["normal", "small"] },
  },
} satisfies Meta<typeof Stamp>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Booked: Story = {};
export const Partial: Story = { args: { tone: "warning", children: "Đặt được 1/2" } };
export const Failed: Story = { args: { tone: "danger", children: "Không được 0/2" } };
export const Running: Story = { args: { tone: "info", children: "Đang chạy" } };
export const Cancelled: Story = { args: { tone: "neutral", children: "Đã hủy" } };
export const Small: Story = { args: { size: "small" } };
