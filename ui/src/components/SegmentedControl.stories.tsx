import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { SegmentedControl } from "./SegmentedControl";

const meta = {
  title: "Choices/SegmentedControl",
  component: SegmentedControl,
  args: {
    label: "Cách xem",
    segments: [
      { id: "list", label: "Danh sách", icon: "tasks" },
      { id: "week", label: "Tuần", icon: "clock" },
    ],
    value: "list",
    onChange: () => {},
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value);
    return <SegmentedControl {...args} value={value} onChange={setValue} />;
  },
} satisfies Meta<typeof SegmentedControl<string>>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const SecondChosen: Story = { args: { value: "week" } };
export const Language: Story = {
  args: {
    label: "Ngôn ngữ",
    segments: [
      { id: "vi", label: "Tiếng Việt" },
      { id: "en", label: "English" },
    ],
    value: "vi",
  },
};
export const Disabled: Story = { args: { isDisabled: true } };
